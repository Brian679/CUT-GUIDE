/*
 * Computer opponent: iterative-deepening alpha-beta search with
 * quiescence search, MVV-LVA move ordering and piece-square tables.
 */
(function (root) {
  'use strict';

  const VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

  // Piece-square tables from White's point of view (index 0 = a8).
  const PST = {
    P: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    N: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    B: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    R: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    Q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    K: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    KEnd: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
  };

  const MATE = 100000;

  /** Static evaluation from the side-to-move's perspective. */
  function evaluate(game) {
    const b = game.board;
    let nonPawn = 0;
    for (const p of b) if (p && p[1] !== 'P' && p[1] !== 'K') nonPawn += VALUE[p[1]];
    const endgame = nonPawn <= 2600;
    let score = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const type = p[1];
      const sq = p[0] === 'w' ? i : (7 - (i >> 3)) * 8 + (i & 7); // mirror for black
      const table = type === 'K' && endgame ? PST.KEnd : PST[type];
      const v = VALUE[type] + table[sq];
      score += p[0] === 'w' ? v : -v;
    }
    return game.turn === 'w' ? score : -score;
  }

  function orderScore(m) {
    let s = 0;
    if (m.captured) s += 10 * VALUE[m.captured[1]] - VALUE[m.piece[1]] + 10000;
    if (m.promotion) s += VALUE[m.promotion] + 9000;
    return s;
  }

  class Searcher {
    constructor(game, deadline) {
      this.game = game;
      this.deadline = deadline;
      this.nodes = 0;
      this.aborted = false;
    }

    timeUp() {
      if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.aborted = true;
      return this.aborted;
    }

    quiesce(alpha, beta, qdepth) {
      if (this.timeUp()) return 0;
      const stand = evaluate(this.game);
      if (stand >= beta || qdepth <= 0) return stand;
      if (stand > alpha) alpha = stand;
      const caps = this.game.moves().filter((m) => m.captured || m.promotion);
      caps.sort((a, b) => orderScore(b) - orderScore(a));
      for (const m of caps) {
        this.game._make(m);
        const score = -this.quiesce(-beta, -alpha, qdepth - 1);
        this.game._unmake();
        if (this.aborted) return 0;
        if (score >= beta) return score;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    search(depth, alpha, beta, ply) {
      if (this.timeUp()) return 0;
      const moves = this.game.moves();
      if (moves.length === 0) return this.game.inCheck() ? -MATE + ply : 0;
      if (ply > 0 && (this.game.halfmove >= 100 || this.game.insufficientMaterial())) return 0;
      if (depth <= 0) return this.quiesce(alpha, beta, 6);

      moves.sort((a, b) => orderScore(b) - orderScore(a));
      let best = -Infinity;
      for (const m of moves) {
        this.game._make(m);
        const score = -this.search(depth - 1, -beta, -alpha, ply + 1);
        this.game._unmake();
        if (this.aborted) return 0;
        if (score > best) best = score;
        if (score > alpha) alpha = score;
        if (alpha >= beta) break;
      }
      return best;
    }
  }

  /**
   * Choose a move for the side to move.
   * @param {Chess} game
   * @param {{maxDepth:number, timeMs:number, randomness:number}} opts
   */
  function chooseMove(game, opts) {
    const { maxDepth = 3, timeMs = 1500, randomness = 0 } = opts || {};
    const rootMoves = game.moves();
    if (!rootMoves.length) return null;
    const searcher = new Searcher(game, Date.now() + timeMs);
    let ordered = rootMoves.slice().sort((a, b) => orderScore(b) - orderScore(a));
    let bestScored = ordered.map((m) => ({ m, score: 0 }));

    for (let depth = 1; depth <= maxDepth; depth++) {
      const scored = [];
      let alpha = -Infinity;
      for (const m of ordered) {
        game._make(m);
        // Wider window when adding randomness so near-equal moves get real scores.
        const score = -searcher.search(depth - 1, -Infinity, -(alpha - randomness), 1);
        game._unmake();
        if (searcher.aborted) break;
        scored.push({ m, score });
        if (score > alpha) alpha = score;
      }
      if (searcher.aborted) break;
      scored.sort((a, b) => b.score - a.score);
      bestScored = scored;
      ordered = scored.map((x) => x.m);
      if (scored[0].score > MATE - 1000) break; // found a forced mate
    }

    // Pick randomly among moves within `randomness` centipawns of the best (weaker levels).
    const top = bestScored[0].score;
    const pool = bestScored.filter((x) => x.score >= top - randomness);
    return pool[Math.floor(Math.random() * pool.length)].m;
  }

  const api = { chooseMove, evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChessAI = api;
})(this);
