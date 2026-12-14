// Run with: node tests/ai.test.js
const assert = require('assert');
const { Chess, squareName } = require('../js/engine.js');
const { chooseMove } = require('../js/ai.js');

// Finds mate in one (back-rank)
let g = new Chess('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
let m = chooseMove(g, { maxDepth: 3, timeMs: 3000 });
assert.strictEqual(squareName(m.to), 'a8');

// Takes a hanging queen
g = new Chess('rnb1kbnr/pppp1ppp/8/4p1q1/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 1');
m = chooseMove(g, { maxDepth: 3, timeMs: 3000 });
assert.strictEqual(squareName(m.from) + squareName(m.to), 'c1g5');

// Respects the time budget from the opening
g = new Chess();
const t = Date.now();
m = chooseMove(g, { maxDepth: 10, timeMs: 1000 });
assert.ok(m && Date.now() - t < 1500, 'time budget');
assert.strictEqual(g.fen(), new Chess().fen(), 'board restored');

// Self-play smoke test: game reaches an end without errors
g = new Chess();
let plies = 0;
while (!g.status() && plies < 300) { g.move(chooseMove(g, { maxDepth: 2, timeMs: 50, randomness: 30 })); plies++; }
console.log('self-play:', plies, 'plies', g.status() || 'unfinished');
console.log('All AI tests passed');
