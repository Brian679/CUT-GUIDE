/* Chess UI: board rendering, click & drag input, game controls. */
(function () {
  'use strict';

  const { Chess, squareName } = window.ChessEngine;
  const { chooseMove } = window.ChessAI;

  const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟︎' };
  const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  const LEVELS = {
    1: { maxDepth: 1, timeMs: 300, randomness: 120 },
    2: { maxDepth: 3, timeMs: 800, randomness: 0 },
    3: { maxDepth: 6, timeMs: 2500, randomness: 0 },
  };
  const STORAGE_KEY = 'chess-app-state-v1';

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const promoEl = $('promotion');

  let game = new Chess();
  let settings = { mode: 'ai', side: 'w', level: '2' };
  let flipped = false;
  let selected = -1;
  let legalFromSelected = [];
  let thinking = false;
  let aiToken = 0;
  let pendingPromotion = null;

  /* ---------------- Persistence ---------------- */

  function save() {
    const moves = game.history.map((h) => ({ from: h.move.from, to: h.move.to, promotion: h.move.promotion }));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, flipped, moves })); } catch (e) { /* ignore */ }
  }

  function restore() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!data) return;
      settings = Object.assign(settings, data.settings);
      flipped = !!data.flipped;
      for (const m of data.moves || []) if (!game.move(m)) break;
    } catch (e) { game = new Chess(); }
  }

  /* ---------------- Rendering ---------------- */

  function pieceEl(piece) {
    const span = document.createElement('span');
    span.className = 'piece ' + piece[0];
    span.textContent = GLYPH[piece[1]];
    return span;
  }

  function render() {
    boardEl.innerHTML = '';
    const last = game.history.length ? game.history[game.history.length - 1].move : null;
    const checkSq = game.inCheck() ? game.kingSquare(game.turn) : -1;
    const hintTargets = new Map(legalFromSelected.map((m) => [m.to, m]));

    for (let n = 0; n < 64; n++) {
      const sq = flipped ? 63 - n : n;
      const r = sq >> 3, c = sq & 7;
      const div = document.createElement('div');
      div.className = 'square ' + ((r + c) % 2 === 0 ? 'light' : 'dark');
      div.dataset.square = sq;
      div.setAttribute('role', 'gridcell');
      div.setAttribute('aria-label', squareName(sq) + (game.board[sq] ? ' ' + game.board[sq] : ''));
      if (last && (sq === last.from || sq === last.to)) div.classList.add('last');
      if (sq === selected) div.classList.add('selected');
      if (sq === checkSq) div.classList.add('check');
      if (hintTargets.has(sq)) {
        div.classList.add('hint');
        if (hintTargets.get(sq).captured) div.classList.add('capture');
      }
      // Coordinates on the edge squares
      if (n % 8 === 0) addCoord(div, 'rank', 8 - r);
      if (n >= 56) addCoord(div, 'file', 'abcdefgh'[c]);
      const p = game.board[sq];
      if (p) div.appendChild(pieceEl(p));
      boardEl.appendChild(div);
    }
    renderPlayers();
    renderMoves();
    renderStatus();
    $('undo').disabled = thinking || game.history.length === 0;
  }

  function addCoord(div, cls, text) {
    const s = document.createElement('span');
    s.className = 'coord ' + cls;
    s.textContent = text;
    div.appendChild(s);
  }

  function renderPlayers() {
    const bottomColor = flipped ? 'b' : 'w';
    const topColor = flipped ? 'w' : 'b';
    const name = (color) => {
      if (settings.mode === 'pvp') return color === 'w' ? 'White' : 'Black';
      return color === settings.side ? 'You' : 'Computer' + (thinking && game.turn === color ? ' (thinking…)' : '');
    };
    $('bottom-name').textContent = name(bottomColor);
    $('top-name').textContent = name(topColor);

    // Captured pieces: what each colour has taken.
    const taken = { w: [], b: [] };
    for (const h of game.history) if (h.move.captured) taken[h.move.piece[0]].push(h.move.captured[1]);
    let material = 0;
    for (const p of game.board) if (p) material += (p[0] === 'w' ? 1 : -1) * VALUE[p[1]];
    const show = (el, color) => {
      const order = 'QRBNP';
      const pieces = taken[color].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      el.textContent = pieces.map((t) => GLYPH[t]).join('');
      const adv = color === 'w' ? material : -material;
      if (adv > 0) {
        const s = document.createElement('span');
        s.className = 'adv';
        s.textContent = '+' + adv;
        el.appendChild(s);
      }
    };
    show($('bottom-captured'), bottomColor);
    show($('top-captured'), topColor);
  }

  function renderMoves() {
    const list = $('moves');
    list.innerHTML = '';
    const sans = game.history.map((h) => h.move.san);
    for (let i = 0; i < sans.length; i += 2) {
      const li = document.createElement('li');
      li.innerHTML = '<span class="num"></span><span></span><span></span>';
      li.children[0].textContent = i / 2 + 1 + '.';
      li.children[1].textContent = sans[i];
      li.children[2].textContent = sans[i + 1] || '';
      list.appendChild(li);
    }
    const all = list.querySelectorAll('li span:not(.num)');
    const lastSpan = all[sans.length - 1];
    if (lastSpan) lastSpan.classList.add('current');
    list.scrollTop = list.scrollHeight;
  }

  function renderStatus() {
    const el = $('status');
    const st = game.status();
    el.classList.toggle('over', !!st);
    const colorName = (c) => (c === 'w' ? 'White' : 'Black');
    if (st) {
      el.textContent = st.reason === 'checkmate'
        ? `Checkmate — ${colorName(st.winner)} wins (${st.result})`
        : `Draw by ${st.reason} (${st.result})`;
    } else {
      el.textContent = `${colorName(game.turn)} to move${game.inCheck() ? ' — check!' : ''}`;
    }
  }

  /* ---------------- Game flow ---------------- */

  function isHumanTurn() {
    return !game.status() && !thinking && (settings.mode === 'pvp' || game.turn === settings.side);
  }

  function select(sq) {
    selected = sq;
    legalFromSelected = sq >= 0 ? game.moves(sq) : [];
  }

  function tryMove(from, to) {
    const options = legalFromSelected.filter((m) => m.from === from && m.to === to);
    if (!options.length) return false;
    if (options.some((m) => m.promotion)) {
      askPromotion(from, to);
      return true;
    }
    commit({ from, to });
    return true;
  }

  function commit(spec) {
    game.move(spec);
    select(-1);
    save();
    render();
    maybeAiMove();
  }

  function askPromotion(from, to) {
    pendingPromotion = { from, to };
    promoEl.innerHTML = '';
    for (const t of ['Q', 'R', 'B', 'N']) {
      const b = document.createElement('button');
      b.setAttribute('aria-label', { Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight' }[t]);
      b.appendChild(pieceEl(game.turn + t));
      b.addEventListener('click', () => {
        promoEl.classList.add('hidden');
        const p = pendingPromotion;
        pendingPromotion = null;
        commit({ from: p.from, to: p.to, promotion: t });
      });
      promoEl.appendChild(b);
    }
    const cancel = document.createElement('button');
    cancel.textContent = '✕';
    cancel.setAttribute('aria-label', 'Cancel');
    cancel.addEventListener('click', () => { promoEl.classList.add('hidden'); pendingPromotion = null; select(-1); render(); });
    promoEl.appendChild(cancel);
    promoEl.classList.remove('hidden');
  }

  function maybeAiMove() {
    if (settings.mode !== 'ai' || game.status() || game.turn === settings.side) return;
    thinking = true;
    const token = ++aiToken;
    render();
    // Let the browser paint before the (synchronous) search starts.
    setTimeout(() => {
      if (token !== aiToken) return;
      const start = Date.now();
      const m = chooseMove(game, LEVELS[settings.level]);
      // Small minimum delay so instant replies don't feel jarring.
      setTimeout(() => {
        if (token !== aiToken) return;
        thinking = false;
        if (m) game.move(m);
        save();
        render();
      }, Math.max(0, 250 - (Date.now() - start)));
    }, 30);
  }

  function newGame() {
    aiToken++;
    thinking = false;
    promoEl.classList.add('hidden');
    game = new Chess();
    flipped = settings.mode === 'ai' && settings.side === 'b';
    select(-1);
    save();
    render();
    maybeAiMove();
  }

  function undo() {
    if (thinking || !game.history.length) return;
    game.undo();
    // Against the computer, step back to the player's own turn.
    if (settings.mode === 'ai' && game.turn !== settings.side && game.history.length) game.undo();
    select(-1);
    save();
    render();
    maybeAiMove();
  }

  /* ---------------- Input: click & drag ---------------- */

  let drag = null;

  function squareFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    const sqEl = el && el.closest('.square');
    return sqEl ? parseInt(sqEl.dataset.square, 10) : -1;
  }

  boardEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pendingPromotion) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (sq < 0) return;
    const p = game.board[sq];

    if (selected >= 0 && sq !== selected && tryMove(selected, sq)) return;

    if (p && p[0] === game.turn && isHumanTurn()) {
      select(sq);
      render();
      const pieceNode = boardEl.querySelector(`[data-square="${sq}"] .piece`);
      const ghost = pieceEl(p);
      ghost.classList.add('drag-ghost');
      ghost.style.left = e.clientX + 'px';
      ghost.style.top = e.clientY + 'px';
      drag = { from: sq, ghost, pieceNode, moved: false, startX: e.clientX, startY: e.clientY };
      boardEl.setPointerCapture(e.pointerId);
    } else {
      select(-1);
      render();
    }
  });

  boardEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
      drag.moved = true;
      document.body.appendChild(drag.ghost);
      if (drag.pieceNode) drag.pieceNode.classList.add('dragging');
    }
    drag.ghost.style.left = e.clientX + 'px';
    drag.ghost.style.top = e.clientY + 'px';
  });

  function endDrag(e, cancelled) {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.ghost.remove();
    if (d.pieceNode) d.pieceNode.classList.remove('dragging');
    if (!d.moved || cancelled) return; // a simple click keeps the piece selected
    const to = squareFromPoint(e.clientX, e.clientY);
    if (to >= 0 && to !== d.from && tryMove(d.from, to)) return;
    render();
  }
  boardEl.addEventListener('pointerup', (e) => endDrag(e, false));
  boardEl.addEventListener('pointercancel', (e) => endDrag(e, true));

  /* ---------------- Controls ---------------- */

  function syncControls() {
    $('mode').value = settings.mode;
    $('side').value = settings.side;
    $('level').value = settings.level;
    const ai = settings.mode === 'ai';
    $('side-label').classList.toggle('hidden', !ai);
    $('level-label').classList.toggle('hidden', !ai);
  }

  $('mode').addEventListener('change', (e) => { settings.mode = e.target.value; syncControls(); newGame(); });
  $('side').addEventListener('change', (e) => { settings.side = e.target.value; newGame(); });
  $('level').addEventListener('change', (e) => { settings.level = e.target.value; save(); });
  $('new-game').addEventListener('click', newGame);
  $('undo').addEventListener('click', undo);
  $('flip').addEventListener('click', () => { flipped = !flipped; save(); render(); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
    if (e.key === 'Escape' && !pendingPromotion) { select(-1); render(); }
  });

  /* ---------------- Start ---------------- */
  restore();
  syncControls();
  render();
  maybeAiMove();
})();
