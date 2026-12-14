// Run with: node tests/perft.test.js
const assert = require('assert');
const { Chess } = require('../js/engine.js');

function perft(g, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of g.moves()) { g._make(m); n += perft(g, depth - 1); g._unmake(); }
  return n;
}

const cases = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];
for (const [fen, expected] of cases) {
  const g = new Chess(fen);
  expected.forEach((n, i) => assert.strictEqual(perft(g, i + 1), n, `${fen} depth ${i + 1}`));
  assert.strictEqual(g.fen(), fen, 'board restored after perft');
}

// Game flow: fool's mate, SAN, undo
const g = new Chess();
const sq = require('../js/engine.js').squareIndex;
const play = (f, t) => g.move({ from: sq(f), to: sq(t) }).san;
assert.deepStrictEqual([play('f2', 'f3'), play('e7', 'e5'), play('g2', 'g4'), play('d8', 'h4')], ['f3', 'e5', 'g4', 'Qh4#']);
assert.strictEqual(g.status().reason, 'checkmate');
g.undo();
assert.strictEqual(g.status(), null);

// Stalemate and insufficient material
assert.strictEqual(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status().reason, 'stalemate');
assert.strictEqual(new Chess('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1').status().reason, 'insufficient material');

// Threefold repetition
const r = new Chess();
for (let i = 0; i < 2; i++) {
  r.move({ from: sq('g1'), to: sq('f3') }); r.move({ from: sq('g8'), to: sq('f6') });
  r.move({ from: sq('f3'), to: sq('g1') }); r.move({ from: sq('f6'), to: sq('g8') });
}
assert.strictEqual(r.status().reason, 'threefold repetition');

console.log('All engine tests passed');
