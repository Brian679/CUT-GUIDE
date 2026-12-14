/*
 * Chess rules engine.
 * Board: 64-element array, index 0 = a8, 63 = h1. Pieces are strings like "wP", "bK", or null.
 * Moves: { from, to, piece, captured, promotion, flags } where flags may contain
 *   'c' capture, 'e' en passant, 'k' kingside castle, 'q' queenside castle, 'b' double pawn push, 'p' promotion.
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const BISHOP = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ROOK = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  const rowOf = (i) => i >> 3;
  const colOf = (i) => i & 7;
  const idx = (r, c) => r * 8 + c;
  const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const other = (color) => (color === 'w' ? 'b' : 'w');

  function squareName(i) {
    return FILES[colOf(i)] + (8 - rowOf(i));
  }
  function squareIndex(name) {
    return idx(8 - parseInt(name[1], 10), FILES.indexOf(name[0]));
  }

  class Chess {
    constructor(fen) {
      this.load(fen || START_FEN);
    }

    load(fen) {
      const parts = fen.trim().split(/\s+/);
      this.board = new Array(64).fill(null);
      let i = 0;
      for (const ch of parts[0]) {
        if (ch === '/') continue;
        if (/\d/.test(ch)) { i += parseInt(ch, 10); continue; }
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        this.board[i++] = color + ch.toUpperCase();
      }
      this.turn = parts[1] || 'w';
      const c = parts[2] || '-';
      this.castling = { wK: c.includes('K'), wQ: c.includes('Q'), bK: c.includes('k'), bQ: c.includes('q') };
      this.epSquare = parts[3] && parts[3] !== '-' ? squareIndex(parts[3]) : -1;
      this.halfmove = parseInt(parts[4] || '0', 10);
      this.fullmove = parseInt(parts[5] || '1', 10);
      this.history = [];
      this.positionCounts = {};
      this._recordPosition();
    }

    fen() {
      let s = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[idx(r, c)];
          if (!p) { empty++; continue; }
          if (empty) { s += empty; empty = 0; }
          s += p[0] === 'w' ? p[1] : p[1].toLowerCase();
        }
        if (empty) s += empty;
        if (r < 7) s += '/';
      }
      let cast = (this.castling.wK ? 'K' : '') + (this.castling.wQ ? 'Q' : '') +
                 (this.castling.bK ? 'k' : '') + (this.castling.bQ ? 'q' : '');
      return [s, this.turn, cast || '-', this.epSquare >= 0 ? squareName(this.epSquare) : '-',
        this.halfmove, this.fullmove].join(' ');
    }

    _positionKey() {
      return this.fen().split(' ').slice(0, 4).join(' ');
    }
    _recordPosition() {
      const k = this._positionKey();
      this.positionCounts[k] = (this.positionCounts[k] || 0) + 1;
    }

    get(sq) { return this.board[sq]; }

    kingSquare(color) {
      return this.board.indexOf(color + 'K');
    }

    /** Is square `sq` attacked by any piece of `byColor`? */
    isAttacked(sq, byColor) {
      const r = rowOf(sq), c = colOf(sq), b = this.board;
      // Pawns
      const pr = byColor === 'w' ? r + 1 : r - 1;
      for (const dc of [-1, 1]) {
        if (onBoard(pr, c + dc) && b[idx(pr, c + dc)] === byColor + 'P') return true;
      }
      for (const [dr, dc] of KNIGHT) {
        if (onBoard(r + dr, c + dc) && b[idx(r + dr, c + dc)] === byColor + 'N') return true;
      }
      for (const [dr, dc] of KING) {
        if (onBoard(r + dr, c + dc) && b[idx(r + dr, c + dc)] === byColor + 'K') return true;
      }
      const slide = (dirs, types) => {
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (onBoard(rr, cc)) {
            const p = b[idx(rr, cc)];
            if (p) {
              if (p[0] === byColor && types.includes(p[1])) return true;
              break;
            }
            rr += dr; cc += dc;
          }
        }
        return false;
      };
      return slide(BISHOP, 'BQ') || slide(ROOK, 'RQ');
    }

    inCheck(color) {
      color = color || this.turn;
      const k = this.kingSquare(color);
      return k >= 0 && this.isAttacked(k, other(color));
    }

    _pseudoMoves(color) {
      const moves = [], b = this.board;
      const add = (from, to, flags, promotion) => {
        const captured = flags.includes('e') ? other(color) + 'P' : b[to];
        moves.push({ from, to, piece: b[from], captured: captured || null, promotion: promotion || null, flags });
      };
      for (let from = 0; from < 64; from++) {
        const p = b[from];
        if (!p || p[0] !== color) continue;
        const r = rowOf(from), c = colOf(from), type = p[1];

        if (type === 'P') {
          const dir = color === 'w' ? -1 : 1;
          const startRow = color === 'w' ? 6 : 1;
          const promoRow = color === 'w' ? 0 : 7;
          const pushPawn = (to, flags) => {
            if (rowOf(to) === promoRow) {
              for (const pr of ['Q', 'R', 'B', 'N']) add(from, to, flags + 'p', pr);
            } else add(from, to, flags);
          };
          const one = idx(r + dir, c);
          if (onBoard(r + dir, c) && !b[one]) {
            pushPawn(one, '');
            const two = idx(r + 2 * dir, c);
            if (r === startRow && !b[two]) add(from, two, 'b');
          }
          for (const dc of [-1, 1]) {
            if (!onBoard(r + dir, c + dc)) continue;
            const to = idx(r + dir, c + dc);
            if (b[to] && b[to][0] !== color) pushPawn(to, 'c');
            else if (to === this.epSquare) add(from, to, 'ce');
          }
          continue;
        }

        if (type === 'N' || type === 'K') {
          for (const [dr, dc] of type === 'N' ? KNIGHT : KING) {
            if (!onBoard(r + dr, c + dc)) continue;
            const to = idx(r + dr, c + dc);
            if (!b[to]) add(from, to, '');
            else if (b[to][0] !== color) add(from, to, 'c');
          }
          if (type === 'K') this._castleMoves(color, from, add);
          continue;
        }

        const dirs = type === 'B' ? BISHOP : type === 'R' ? ROOK : BISHOP.concat(ROOK);
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (onBoard(rr, cc)) {
            const to = idx(rr, cc);
            if (!b[to]) add(from, to, '');
            else {
              if (b[to][0] !== color) add(from, to, 'c');
              break;
            }
            rr += dr; cc += dc;
          }
        }
      }
      return moves;
    }

    _castleMoves(color, from, add) {
      const home = color === 'w' ? 60 : 4;
      if (from !== home) return;
      const opp = other(color), b = this.board;
      if (this.isAttacked(home, opp)) return;
      if (this.castling[color + 'K'] && !b[home + 1] && !b[home + 2] && b[home + 3] === color + 'R' &&
          !this.isAttacked(home + 1, opp) && !this.isAttacked(home + 2, opp)) {
        add(from, home + 2, 'k');
      }
      if (this.castling[color + 'Q'] && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === color + 'R' &&
          !this.isAttacked(home - 1, opp) && !this.isAttacked(home - 2, opp)) {
        add(from, home - 2, 'q');
      }
    }

    /** All legal moves for the side to move (optionally only from `square`). */
    moves(square) {
      const color = this.turn;
      const legal = [];
      for (const m of this._pseudoMoves(color)) {
        if (square !== undefined && m.from !== square) continue;
        this._make(m);
        if (!this.inCheck(color)) legal.push(m);
        this._unmake();
      }
      return legal;
    }

    _make(m) {
      const b = this.board, color = m.piece[0];
      this.history.push({
        move: m, castling: Object.assign({}, this.castling), epSquare: this.epSquare,
        halfmove: this.halfmove, fullmove: this.fullmove,
      });
      b[m.to] = m.promotion ? color + m.promotion : m.piece;
      b[m.from] = null;
      if (m.flags.includes('e')) b[m.to + (color === 'w' ? 8 : -8)] = null;
      if (m.flags.includes('k')) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null; }
      if (m.flags.includes('q')) { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null; }

      // Castling rights
      if (m.piece[1] === 'K') { this.castling[color + 'K'] = false; this.castling[color + 'Q'] = false; }
      const rookSquares = { 63: 'wK', 56: 'wQ', 7: 'bK', 0: 'bQ' };
      if (rookSquares[m.from]) this.castling[rookSquares[m.from]] = false;
      if (rookSquares[m.to]) this.castling[rookSquares[m.to]] = false;

      this.epSquare = m.flags.includes('b') ? (m.from + m.to) / 2 : -1;
      this.halfmove = m.piece[1] === 'P' || m.captured ? 0 : this.halfmove + 1;
      if (color === 'b') this.fullmove++;
      this.turn = other(color);
    }

    _unmake() {
      const h = this.history.pop();
      if (!h) return null;
      const m = h.move, b = this.board, color = m.piece[0];
      b[m.from] = m.piece;
      b[m.to] = m.flags.includes('e') ? null : m.captured;
      if (m.flags.includes('e')) b[m.to + (color === 'w' ? 8 : -8)] = m.captured;
      if (m.flags.includes('k')) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = null; }
      if (m.flags.includes('q')) { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = null; }
      this.castling = h.castling;
      this.epSquare = h.epSquare;
      this.halfmove = h.halfmove;
      this.fullmove = h.fullmove;
      this.turn = color;
      return m;
    }

    /** Play a legal move. Accepts a move object, or {from, to, promotion}. Returns the move with SAN, or null. */
    move(spec) {
      const candidates = this.moves(spec.from).filter((m) =>
        m.to === spec.to && (!m.promotion || m.promotion === (spec.promotion || 'Q')));
      if (!candidates.length) return null;
      const m = candidates[0];
      m.san = this.san(m);
      this._make(m);
      this._recordPosition();
      if (this.inCheck()) m.san += this.moves().length ? '+' : '#';
      return m;
    }

    undo() {
      if (!this.history.length) return null;
      const k = this._positionKey();
      if (--this.positionCounts[k] <= 0) delete this.positionCounts[k];
      return this._unmake();
    }

    /** Standard algebraic notation (without check suffix). */
    san(m) {
      if (m.flags.includes('k')) return 'O-O';
      if (m.flags.includes('q')) return 'O-O-O';
      const type = m.piece[1];
      let s = '';
      if (type === 'P') {
        if (m.captured) s += FILES[colOf(m.from)] + 'x';
        s += squareName(m.to);
        if (m.promotion) s += '=' + m.promotion;
        return s;
      }
      s += type;
      const others = this.moves().filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      if (others.length) {
        const sameFile = others.some((o) => colOf(o.from) === colOf(m.from));
        const sameRank = others.some((o) => rowOf(o.from) === rowOf(m.from));
        if (!sameFile) s += FILES[colOf(m.from)];
        else if (!sameRank) s += 8 - rowOf(m.from);
        else s += squareName(m.from);
      }
      if (m.captured) s += 'x';
      return s + squareName(m.to);
    }

    insufficientMaterial() {
      const pieces = [];
      for (let i = 0; i < 64; i++) {
        const p = this.board[i];
        if (p && p[1] !== 'K') pieces.push({ p, i });
      }
      if (pieces.length === 0) return true;
      if (pieces.length === 1 && 'NB'.includes(pieces[0].p[1])) return true;
      // Only bishops, all on the same colour squares
      if (pieces.every((x) => x.p[1] === 'B')) {
        const shade = (i) => (rowOf(i) + colOf(i)) % 2;
        return pieces.every((x) => shade(x.i) === shade(pieces[0].i));
      }
      return false;
    }

    /** Returns null while the game is ongoing, else { result, reason }. */
    status() {
      if (this.moves().length === 0) {
        if (this.inCheck()) return { result: this.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate', winner: other(this.turn) };
        return { result: '½-½', reason: 'stalemate' };
      }
      if (this.insufficientMaterial()) return { result: '½-½', reason: 'insufficient material' };
      if (this.halfmove >= 100) return { result: '½-½', reason: '50-move rule' };
      if ((this.positionCounts[this._positionKey()] || 0) >= 3) return { result: '½-½', reason: 'threefold repetition' };
      return null;
    }
  }

  const api = { Chess, START_FEN, squareName, squareIndex, rowOf, colOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChessEngine = api;
})(this);
