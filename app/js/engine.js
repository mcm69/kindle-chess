(function (root) {
    'use strict';

    var EMPTY = 0;
    var WHITE = 8;
    var BLACK = 16;
    var COLOR_MASK = 24;
    var TYPE_MASK = 7;

    var PAWN = 1;
    var KNIGHT = 2;
    var BISHOP = 3;
    var ROOK = 4;
    var QUEEN = 5;
    var KING = 6;

    var FLAG_NORMAL = 0;
    var FLAG_EP = 1;
    var FLAG_CASTLE_K = 2;
    var FLAG_CASTLE_Q = 3;
    var FLAG_PAWN_TWO = 4;

    var CASTLE_WK = 1;
    var CASTLE_WQ = 2;
    var CASTLE_BK = 4;
    var CASTLE_BQ = 8;

    var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    var KNIGHT_OFFSETS = [-33, -31, -18, -14, 14, 18, 31, 33];
    var BISHOP_OFFSETS = [-17, -15, 15, 17];
    var ROOK_OFFSETS = [-16, -1, 1, 16];
    var KING_OFFSETS = [-17, -16, -15, -1, 1, 15, 16, 17];

    var PIECE_LETTERS = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
    var SAN_LETTERS = ['', '', 'N', 'B', 'R', 'Q', 'K'];
    var FILES = 'abcdefgh';
    var RANKS = '87654321';

    var PIECE_VALUES = [0, 100, 320, 330, 500, 900, 0];

    var CASTLE_MASK = (function () {
        var mask = [];
        var i;
        for (i = 0; i < 128; i++) {
            mask[i] = 15;
        }
        // a8, e8, h8
        mask[0x00] = 15 ^ CASTLE_BQ;
        mask[0x04] = 15 ^ (CASTLE_BK | CASTLE_BQ);
        mask[0x07] = 15 ^ CASTLE_BK;
        // a1, e1, h1
        mask[0x70] = 15 ^ CASTLE_WQ;
        mask[0x74] = 15 ^ (CASTLE_WK | CASTLE_WQ);
        mask[0x77] = 15 ^ CASTLE_WK;
        return mask;
    }());

    // Deterministic xorshift32 Zobrist tables (dual 32-bit Hi/Lo)
    var ZOBRIST = (function () {
        var seed = 0x12345678;
        function nextRand32() {
            seed ^= (seed << 13);
            seed ^= (seed >>> 17);
            seed ^= (seed << 5);
            return seed >>> 0;
        }

        // Indexed by [pieceCode * 128 + sq] for pieceCode 0..22
        var piecesHi = [];
        var piecesLo = [];
        var i;
        for (i = 0; i < 24 * 128; i++) {
            piecesHi[i] = nextRand32();
            piecesLo[i] = nextRand32();
        }
        var castlingHi = [];
        var castlingLo = [];
        for (i = 0; i < 16; i++) {
            castlingHi[i] = nextRand32();
            castlingLo[i] = nextRand32();
        }
        var epHi = [];
        var epLo = [];
        for (i = 0; i < 8; i++) {
            epHi[i] = nextRand32();
            epLo[i] = nextRand32();
        }
        var sideHi = nextRand32();
        var sideLo = nextRand32();

        return {
            piecesHi: piecesHi,
            piecesLo: piecesLo,
            castlingHi: castlingHi,
            castlingLo: castlingLo,
            epHi: epHi,
            epLo: epLo,
            sideHi: sideHi,
            sideLo: sideLo
        };
    }());

    function packMove(from, to, promo, captured, flags) {
        return (from & 127) |
            ((to & 127) << 7) |
            ((promo & 7) << 14) |
            ((captured & 31) << 17) |
            ((flags & 7) << 22);
    }

    function moveFrom(m) { return m & 127; }
    function moveTo(m) { return (m >>> 7) & 127; }
    function movePromo(m) { return (m >>> 14) & 7; }
    function moveCaptured(m) { return (m >>> 17) & 31; }
    function moveFlags(m) { return (m >>> 22) & 7; }

    function squareToAlgebraic(sq) {
        if (sq < 0 || (sq & 0x88)) {
            return '-';
        }
        return FILES.charAt(sq & 7) + RANKS.charAt(sq >>> 4);
    }

    function algebraicToSquare(str) {
        if (!str || str.length < 2) {
            return -1;
        }
        var file = FILES.indexOf(str.charAt(0));
        var rank = RANKS.indexOf(str.charAt(1));
        if (file < 0 || rank < 0) {
            return -1;
        }
        return (rank << 4) | file;
    }

    function computeHash(state) {
        var hi = 0;
        var lo = 0;
        var rank, file, sq, p, idx;
        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = state.board[sq];
                if (p) {
                    idx = (p << 7) | sq;
                    hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
                    lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
                }
            }
        }
        hi = (hi ^ ZOBRIST.castlingHi[state.castling]) >>> 0;
        lo = (lo ^ ZOBRIST.castlingLo[state.castling]) >>> 0;
        if (state.epSquare !== -1) {
            var epFile = state.epSquare & 7;
            hi = (hi ^ ZOBRIST.epHi[epFile]) >>> 0;
            lo = (lo ^ ZOBRIST.epLo[epFile]) >>> 0;
        }
        if (state.turn === BLACK) {
            hi = (hi ^ ZOBRIST.sideHi) >>> 0;
            lo = (lo ^ ZOBRIST.sideLo) >>> 0;
        }
        state.hashHi = hi >>> 0;
        state.hashLo = lo >>> 0;
    }

    function createEmptyState() {
        var board = [];
        var i;
        for (i = 0; i < 128; i++) {
            board[i] = EMPTY;
        }
        return {
            board: board,
            turn: WHITE,
            castling: 0,
            epSquare: -1,
            halfmoveClock: 0,
            fullmoveNumber: 1,
            kings: { 8: -1, 16: -1 },
            hashHi: 0,
            hashLo: 0,
            history: []
        };
    }

    function loadFEN(fen) {
        if (!fen || typeof fen !== 'string') {
            return null;
        }
        var parts = fen.replace(/^\s+|\s+$/g, '').split(/\s+/);
        if (parts.length < 4) {
            return null;
        }
        var state = createEmptyState();
        var rows = parts[0].split('/');
        if (rows.length !== 8) {
            return null;
        }

        var rank, i, ch, file, sq, color, type, code;
        for (rank = 0; rank < 8; rank++) {
            file = 0;
            for (i = 0; i < rows[rank].length; i++) {
                ch = rows[rank].charAt(i);
                if (ch >= '1' && ch <= '8') {
                    file += parseInt(ch, 10);
                } else {
                    if (file >= 8) {
                        return null;
                    }
                    color = (ch >= 'A' && ch <= 'Z') ? WHITE : BLACK;
                    type = PIECE_LETTERS.indexOf(ch.toLowerCase());
                    if (type <= 0) {
                        return null;
                    }
                    code = color | type;
                    sq = (rank << 4) | file;
                    state.board[sq] = code;
                    if (type === KING) {
                        state.kings[color] = sq;
                    }
                    file++;
                }
            }
            if (file !== 8) {
                return null;
            }
        }

        if (state.kings[WHITE] === -1 || state.kings[BLACK] === -1) {
            return null;
        }

        if (parts[1] === 'w') {
            state.turn = WHITE;
        } else if (parts[1] === 'b') {
            state.turn = BLACK;
        } else {
            return null;
        }

        var castStr = parts[2];
        if (castStr !== '-') {
            for (i = 0; i < castStr.length; i++) {
                ch = castStr.charAt(i);
                if (ch === 'K') { state.castling |= CASTLE_WK; }
                else if (ch === 'Q') { state.castling |= CASTLE_WQ; }
                else if (ch === 'k') { state.castling |= CASTLE_BK; }
                else if (ch === 'q') { state.castling |= CASTLE_BQ; }
                else { return null; }
            }
        }

        if (parts[3] !== '-') {
            var ep = algebraicToSquare(parts[3]);
            if (ep === -1) {
                return null;
            }
            state.epSquare = ep;
        }

        state.halfmoveClock = (parts.length >= 5) ? (parseInt(parts[4], 10) || 0) : 0;
        state.fullmoveNumber = (parts.length >= 6) ? (parseInt(parts[5], 10) || 1) : 1;

        computeHash(state);
        return state;
    }

    function createState(fen) {
        return loadFEN(fen || START_FEN);
    }

    function cloneState(state) {
        var copy = createEmptyState();
        var i;
        for (i = 0; i < 128; i++) {
            copy.board[i] = state.board[i];
        }
        copy.turn = state.turn;
        copy.castling = state.castling;
        copy.epSquare = state.epSquare;
        copy.halfmoveClock = state.halfmoveClock;
        copy.fullmoveNumber = state.fullmoveNumber;
        copy.kings[WHITE] = state.kings[WHITE];
        copy.kings[BLACK] = state.kings[BLACK];
        copy.hashHi = state.hashHi;
        copy.hashLo = state.hashLo;
        for (i = 0; i < state.history.length; i++) {
            var h = state.history[i];
            copy.history.push({
                move: h.move,
                castling: h.castling,
                epSquare: h.epSquare,
                halfmoveClock: h.halfmoveClock,
                hashHi: h.hashHi,
                hashLo: h.hashLo
            });
        }
        return copy;
    }

    function toFEN(state) {
        var ranks = [];
        var rank, file, emptyCount, sq, p, ch, row;
        for (rank = 0; rank < 8; rank++) {
            row = '';
            emptyCount = 0;
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = state.board[sq];
                if (!p) {
                    emptyCount++;
                } else {
                    if (emptyCount > 0) {
                        row += String(emptyCount);
                        emptyCount = 0;
                    }
                    ch = PIECE_LETTERS[p & TYPE_MASK];
                    row += ((p & COLOR_MASK) === WHITE) ? ch.toUpperCase() : ch;
                }
            }
            if (emptyCount > 0) {
                row += String(emptyCount);
            }
            ranks.push(row);
        }

        var cast = '';
        if (state.castling & CASTLE_WK) { cast += 'K'; }
        if (state.castling & CASTLE_WQ) { cast += 'Q'; }
        if (state.castling & CASTLE_BK) { cast += 'k'; }
        if (state.castling & CASTLE_BQ) { cast += 'q'; }
        if (!cast) { cast = '-'; }

        return ranks.join('/') + ' ' +
            (state.turn === WHITE ? 'w' : 'b') + ' ' +
            cast + ' ' +
            (state.epSquare === -1 ? '-' : squareToAlgebraic(state.epSquare)) + ' ' +
            state.halfmoveClock + ' ' +
            state.fullmoveNumber;
    }

    function isSquareAttacked(state, sq, byColor) {
        var board = state.board;
        var i, off, target, p, pType;

        // Pawn attacks (from target square looking backwards toward attacker)
        var pawnChar = byColor | PAWN;
        if (byColor === WHITE) {
            if (!((sq + 15) & 0x88) && board[sq + 15] === pawnChar) { return true; }
            if (!((sq + 17) & 0x88) && board[sq + 17] === pawnChar) { return true; }
        } else {
            if (!((sq - 15) & 0x88) && board[sq - 15] === pawnChar) { return true; }
            if (!((sq - 17) & 0x88) && board[sq - 17] === pawnChar) { return true; }
        }

        // Knight attacks
        var knightCode = byColor | KNIGHT;
        for (i = 0; i < 8; i++) {
            target = sq + KNIGHT_OFFSETS[i];
            if (!(target & 0x88) && board[target] === knightCode) {
                return true;
            }
        }

        // King attacks
        var kingCode = byColor | KING;
        for (i = 0; i < 8; i++) {
            target = sq + KING_OFFSETS[i];
            if (!(target & 0x88) && board[target] === kingCode) {
                return true;
            }
        }

        // Diagonal rays (Bishop / Queen)
        for (i = 0; i < 4; i++) {
            off = BISHOP_OFFSETS[i];
            target = sq + off;
            while (!(target & 0x88)) {
                p = board[target];
                if (p) {
                    if ((p & COLOR_MASK) === byColor) {
                        pType = p & TYPE_MASK;
                        if (pType === BISHOP || pType === QUEEN) {
                            return true;
                        }
                    }
                    break;
                }
                target += off;
            }
        }

        // Orthogonal rays (Rook / Queen)
        for (i = 0; i < 4; i++) {
            off = ROOK_OFFSETS[i];
            target = sq + off;
            while (!(target & 0x88)) {
                p = board[target];
                if (p) {
                    if ((p & COLOR_MASK) === byColor) {
                        pType = p & TYPE_MASK;
                        if (pType === ROOK || pType === QUEEN) {
                            return true;
                        }
                    }
                    break;
                }
                target += off;
            }
        }

        return false;
    }

    function isInCheck(state, color) {
        var c = color || state.turn;
        var enemy = (c === WHITE) ? BLACK : WHITE;
        return isSquareAttacked(state, state.kings[c], enemy);
    }

    function pushPawnMoves(moves, from, to, captured, flags, isPromo) {
        if (isPromo) {
            moves.push(packMove(from, to, QUEEN, captured, flags));
            moves.push(packMove(from, to, ROOK, captured, flags));
            moves.push(packMove(from, to, BISHOP, captured, flags));
            moves.push(packMove(from, to, KNIGHT, captured, flags));
        } else {
            moves.push(packMove(from, to, 0, captured, flags));
        }
    }

    function pushPiecePseudoMoves(state, sq, moves, capturesOnly) {
        var board = state.board;
        var p = board[sq];
        var us = state.turn;
        if (!p || (p & COLOR_MASK) !== us) {
            return;
        }
        var them = (us === WHITE) ? BLACK : WHITE;
        var pType = p & TYPE_MASK;
        var rank = sq >>> 4;
        var i, off, target, cap, toRank;

        if (pType === PAWN) {
            var pawnDir = (us === WHITE) ? -16 : 16;
            var startRank = (us === WHITE) ? 6 : 1;
            var promoRank = (us === WHITE) ? 0 : 7;

            target = sq + pawnDir;
            if (!(target & 0x88) && board[target] === EMPTY) {
                toRank = target >>> 4;
                if (toRank === promoRank) {
                    pushPawnMoves(moves, sq, target, 0, FLAG_NORMAL, true);
                } else if (!capturesOnly) {
                    moves.push(packMove(sq, target, 0, 0, FLAG_NORMAL));
                    if (rank === startRank) {
                        var two = target + pawnDir;
                        if (board[two] === EMPTY) {
                            moves.push(packMove(sq, two, 0, 0, FLAG_PAWN_TWO));
                        }
                    }
                }
            }

            var capOffsets = (us === WHITE) ? [-17, -15] : [15, 17];
            for (i = 0; i < 2; i++) {
                target = sq + capOffsets[i];
                if (target & 0x88) {
                    continue;
                }
                cap = board[target];
                if (cap && (cap & COLOR_MASK) === them) {
                    toRank = target >>> 4;
                    pushPawnMoves(moves, sq, target, cap, FLAG_NORMAL, toRank === promoRank);
                } else if (target === state.epSquare) {
                    moves.push(packMove(sq, target, 0, them | PAWN, FLAG_EP));
                }
            }
        } else if (pType === KNIGHT) {
            for (i = 0; i < 8; i++) {
                target = sq + KNIGHT_OFFSETS[i];
                if (target & 0x88) { continue; }
                cap = board[target];
                if (cap === EMPTY) {
                    if (!capturesOnly) {
                        moves.push(packMove(sq, target, 0, 0, FLAG_NORMAL));
                    }
                } else if ((cap & COLOR_MASK) === them) {
                    moves.push(packMove(sq, target, 0, cap, FLAG_NORMAL));
                }
            }
        } else if (pType === KING) {
            for (i = 0; i < 8; i++) {
                target = sq + KING_OFFSETS[i];
                if (target & 0x88) { continue; }
                cap = board[target];
                if (cap === EMPTY) {
                    if (!capturesOnly) {
                        moves.push(packMove(sq, target, 0, 0, FLAG_NORMAL));
                    }
                } else if ((cap & COLOR_MASK) === them) {
                    moves.push(packMove(sq, target, 0, cap, FLAG_NORMAL));
                }
            }

            if (!capturesOnly) {
                if (us === WHITE && sq === 0x74) {
                    if ((state.castling & CASTLE_WK) &&
                        board[0x75] === EMPTY && board[0x76] === EMPTY &&
                        board[0x77] === (WHITE | ROOK) &&
                        !isSquareAttacked(state, 0x74, BLACK) &&
                        !isSquareAttacked(state, 0x75, BLACK) &&
                        !isSquareAttacked(state, 0x76, BLACK)) {
                        moves.push(packMove(0x74, 0x76, 0, 0, FLAG_CASTLE_K));
                    }
                    if ((state.castling & CASTLE_WQ) &&
                        board[0x73] === EMPTY && board[0x72] === EMPTY && board[0x71] === EMPTY &&
                        board[0x70] === (WHITE | ROOK) &&
                        !isSquareAttacked(state, 0x74, BLACK) &&
                        !isSquareAttacked(state, 0x73, BLACK) &&
                        !isSquareAttacked(state, 0x72, BLACK)) {
                        moves.push(packMove(0x74, 0x72, 0, 0, FLAG_CASTLE_Q));
                    }
                } else if (us === BLACK && sq === 0x04) {
                    if ((state.castling & CASTLE_BK) &&
                        board[0x05] === EMPTY && board[0x06] === EMPTY &&
                        board[0x07] === (BLACK | ROOK) &&
                        !isSquareAttacked(state, 0x04, WHITE) &&
                        !isSquareAttacked(state, 0x05, WHITE) &&
                        !isSquareAttacked(state, 0x06, WHITE)) {
                        moves.push(packMove(0x04, 0x06, 0, 0, FLAG_CASTLE_K));
                    }
                    if ((state.castling & CASTLE_BQ) &&
                        board[0x03] === EMPTY && board[0x02] === EMPTY && board[0x01] === EMPTY &&
                        board[0x00] === (BLACK | ROOK) &&
                        !isSquareAttacked(state, 0x04, WHITE) &&
                        !isSquareAttacked(state, 0x03, WHITE) &&
                        !isSquareAttacked(state, 0x02, WHITE)) {
                        moves.push(packMove(0x04, 0x02, 0, 0, FLAG_CASTLE_Q));
                    }
                }
            }
        } else {
            var offsets = (pType === BISHOP)
                ? BISHOP_OFFSETS
                : (pType === ROOK ? ROOK_OFFSETS : KING_OFFSETS);
            var numDirs = offsets.length;
            for (i = 0; i < numDirs; i++) {
                off = offsets[i];
                target = sq + off;
                while (!(target & 0x88)) {
                    cap = board[target];
                    if (cap === EMPTY) {
                        if (!capturesOnly) {
                            moves.push(packMove(sq, target, 0, 0, FLAG_NORMAL));
                        }
                    } else {
                        if ((cap & COLOR_MASK) === them) {
                            moves.push(packMove(sq, target, 0, cap, FLAG_NORMAL));
                        }
                        break;
                    }
                    target += off;
                }
            }
        }
    }

    function generatePseudoLegalMoves(state, capturesOnly) {
        var moves = [];
        var board = state.board;
        var us = state.turn;
        var rank, file, sq, p;

        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = board[sq];
                if (p && (p & COLOR_MASK) === us) {
                    pushPiecePseudoMoves(state, sq, moves, capturesOnly);
                }
            }
        }

        return moves;
    }

    function generateLegalMovesFrom(state, sq) {
        if (sq < 0 || (sq & 0x88)) {
            return [];
        }
        var pseudo = [];
        pushPiecePseudoMoves(state, sq, pseudo, false);
        var legal = [];
        var i, m;
        for (i = 0; i < pseudo.length; i++) {
            m = pseudo[i];
            if (makeMove(state, m)) {
                legal.push(m);
            }
            unmakeMove(state);
        }
        return legal;
    }

    function hasAnyLegalMove(state) {
        var board = state.board;
        var us = state.turn;
        var rank, file, sq, p, pseudo, i, ok;
        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = board[sq];
                if (!p || (p & COLOR_MASK) !== us) {
                    continue;
                }
                pseudo = [];
                pushPiecePseudoMoves(state, sq, pseudo, false);
                for (i = 0; i < pseudo.length; i++) {
                    ok = makeMove(state, pseudo[i]);
                    unmakeMove(state);
                    if (ok) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    function makeMove(state, move) {
        var board = state.board;
        var us = state.turn;
        var them = (us === WHITE) ? BLACK : WHITE;
        var from = move & 127;
        var to = (move >>> 7) & 127;
        var promo = (move >>> 14) & 7;
        var captured = (move >>> 17) & 31;
        var flags = (move >>> 22) & 7;

        var piece = board[from];
        var pType = piece & TYPE_MASK;
        var hi = state.hashHi;
        var lo = state.hashLo;

        state.history.push({
            move: move,
            castling: state.castling,
            epSquare: state.epSquare,
            halfmoveClock: state.halfmoveClock,
            hashHi: hi,
            hashLo: lo
        });

        // XOR out old castling & ep
        hi = (hi ^ ZOBRIST.castlingHi[state.castling]) >>> 0;
        lo = (lo ^ ZOBRIST.castlingLo[state.castling]) >>> 0;
        if (state.epSquare !== -1) {
            var oldEpFile = state.epSquare & 7;
            hi = (hi ^ ZOBRIST.epHi[oldEpFile]) >>> 0;
            lo = (lo ^ ZOBRIST.epLo[oldEpFile]) >>> 0;
        }

        // Remove piece from origin
        var idx = (piece << 7) | from;
        hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
        lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
        board[from] = EMPTY;

        // Handle capture
        if (captured) {
            if (flags === FLAG_EP) {
                var capSq = (us === WHITE) ? (to + 16) : (to - 16);
                idx = (captured << 7) | capSq;
                hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
                lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
                board[capSq] = EMPTY;
            } else {
                idx = (captured << 7) | to;
                hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
                lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
            }
        }

        // Place piece (or promoted piece) at destination
        var placed = promo ? (us | promo) : piece;
        board[to] = placed;
        idx = (placed << 7) | to;
        hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
        lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;

        // Handle castling rook shift
        if (flags === FLAG_CASTLE_K) {
            var rFromK = to + 1;
            var rToK = to - 1;
            var rPieceK = board[rFromK];
            board[rFromK] = EMPTY;
            board[rToK] = rPieceK;
            idx = (rPieceK << 7) | rFromK;
            hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
            lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
            idx = (rPieceK << 7) | rToK;
            hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
            lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
        } else if (flags === FLAG_CASTLE_Q) {
            var rFromQ = to - 2;
            var rToQ = to + 1;
            var rPieceQ = board[rFromQ];
            board[rFromQ] = EMPTY;
            board[rToQ] = rPieceQ;
            idx = (rPieceQ << 7) | rFromQ;
            hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
            lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
            idx = (rPieceQ << 7) | rToQ;
            hi = (hi ^ ZOBRIST.piecesHi[idx]) >>> 0;
            lo = (lo ^ ZOBRIST.piecesLo[idx]) >>> 0;
        }

        if (pType === KING) {
            state.kings[us] = to;
        }

        state.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
        state.epSquare = (flags === FLAG_PAWN_TWO) ? ((from + to) >> 1) : -1;
        state.halfmoveClock = (pType === PAWN || captured !== 0) ? 0 : (state.halfmoveClock + 1);
        if (us === BLACK) {
            state.fullmoveNumber++;
        }
        state.turn = them;

        // XOR in new castling, ep, and side
        hi = (hi ^ ZOBRIST.castlingHi[state.castling]) >>> 0;
        lo = (lo ^ ZOBRIST.castlingLo[state.castling]) >>> 0;
        if (state.epSquare !== -1) {
            var newEpFile = state.epSquare & 7;
            hi = (hi ^ ZOBRIST.epHi[newEpFile]) >>> 0;
            lo = (lo ^ ZOBRIST.epLo[newEpFile]) >>> 0;
        }
        state.hashHi = (hi ^ ZOBRIST.sideHi) >>> 0;
        state.hashLo = (lo ^ ZOBRIST.sideLo) >>> 0;

        // Return false if our king is left in check
        return !isSquareAttacked(state, state.kings[us], them);
    }

    function unmakeMove(state) {
        var hist = state.history.pop();
        if (!hist) {
            return;
        }
        var move = hist.move;
        var from = move & 127;
        var to = (move >>> 7) & 127;
        var promo = (move >>> 14) & 7;
        var captured = (move >>> 17) & 31;
        var flags = (move >>> 22) & 7;

        var them = state.turn;
        var us = (them === WHITE) ? BLACK : WHITE;
        var board = state.board;

        state.turn = us;
        state.castling = hist.castling;
        state.epSquare = hist.epSquare;
        state.halfmoveClock = hist.halfmoveClock;
        state.hashHi = hist.hashHi;
        state.hashLo = hist.hashLo;
        if (us === BLACK) {
            state.fullmoveNumber--;
        }

        var movingPiece = promo ? (us | PAWN) : board[to];
        board[from] = movingPiece;

        if ((movingPiece & TYPE_MASK) === KING) {
            state.kings[us] = from;
        }

        if (flags === FLAG_EP) {
            board[to] = EMPTY;
            var capSq = (us === WHITE) ? (to + 16) : (to - 16);
            board[capSq] = captured;
        } else {
            board[to] = captured;
            if (flags === FLAG_CASTLE_K) {
                board[to + 1] = board[to - 1];
                board[to - 1] = EMPTY;
            } else if (flags === FLAG_CASTLE_Q) {
                board[to - 2] = board[to + 1];
                board[to + 1] = EMPTY;
            }
        }
    }

    function generateLegalMoves(state, capturesOnly) {
        var pseudo = generatePseudoLegalMoves(state, capturesOnly);
        var legal = [];
        var i, m;
        for (i = 0; i < pseudo.length; i++) {
            m = pseudo[i];
            if (makeMove(state, m)) {
                legal.push(m);
            }
            unmakeMove(state);
        }
        return legal;
    }

    function moveToUCI(move) {
        var uci = squareToAlgebraic(move & 127) + squareToAlgebraic((move >>> 7) & 127);
        var promo = (move >>> 14) & 7;
        if (promo) {
            uci += PIECE_LETTERS[promo];
        }
        return uci;
    }

    function uciToMove(state, uci) {
        if (!uci || uci.length < 4) {
            return 0;
        }
        var from = algebraicToSquare(uci.slice(0, 2));
        var to = algebraicToSquare(uci.slice(2, 4));
        var promo = (uci.length >= 5) ? PIECE_LETTERS.indexOf(uci.charAt(4).toLowerCase()) : 0;
        if (promo < 0) { promo = 0; }
        var legal = generateLegalMoves(state, false);
        var i, m;
        for (i = 0; i < legal.length; i++) {
            m = legal[i];
            if ((m & 127) === from && ((m >>> 7) & 127) === to && ((m >>> 14) & 7) === promo) {
                return m;
            }
        }
        return 0;
    }

    function moveToSAN(state, move, precomputedLegal) {
        var flags = (move >>> 22) & 7;
        var from = move & 127;
        var to = (move >>> 7) & 127;
        var promo = (move >>> 14) & 7;
        var captured = (move >>> 17) & 31;
        var piece = state.board[from];
        var pType = piece & TYPE_MASK;
        var san = '';

        if (flags === FLAG_CASTLE_K) {
            san = 'O-O';
        } else if (flags === FLAG_CASTLE_Q) {
            san = 'O-O-O';
        } else if (pType === PAWN) {
            if (captured) {
                san = FILES.charAt(from & 7) + 'x';
            }
            san += squareToAlgebraic(to);
            if (promo) {
                san += '=' + SAN_LETTERS[promo];
            }
        } else {
            san = SAN_LETTERS[pType];
            var sameDest = false;
            var sameFile = false;
            var sameRank = false;
            var i, other, oFrom;
            var fromFile = from & 7;
            var fromRank = from >>> 4;

            if (precomputedLegal) {
                for (i = 0; i < precomputedLegal.length; i++) {
                    other = precomputedLegal[i];
                    if (other === move) { continue; }
                    oFrom = other & 127;
                    if (((other >>> 7) & 127) === to && state.board[oFrom] === piece) {
                        sameDest = true;
                        if ((oFrom & 7) === fromFile) { sameFile = true; }
                        if ((oFrom >>> 4) === fromRank) { sameRank = true; }
                    }
                }
            } else if (pType !== KING) {
                var r, f, cSq, candMoves;
                for (r = 0; r < 8; r++) {
                    for (f = 0; f < 8; f++) {
                        cSq = (r << 4) | f;
                        if (cSq !== from && state.board[cSq] === piece) {
                            candMoves = generateLegalMovesFrom(state, cSq);
                            for (i = 0; i < candMoves.length; i++) {
                                if (((candMoves[i] >>> 7) & 127) === to) {
                                    sameDest = true;
                                    if (f === fromFile) { sameFile = true; }
                                    if (r === fromRank) { sameRank = true; }
                                    break;
                                }
                            }
                        }
                    }
                }
            }
            if (sameDest) {
                if (!sameFile) {
                    san += FILES.charAt(fromFile);
                } else if (!sameRank) {
                    san += RANKS.charAt(fromRank);
                } else {
                    san += squareToAlgebraic(from);
                }
            }
            if (captured) {
                san += 'x';
            }
            san += squareToAlgebraic(to);
        }

        // Apply move temporarily to check check / checkmate suffix
        makeMove(state, move);
        if (isInCheck(state, state.turn)) {
            san += hasAnyLegalMove(state) ? '+' : '#';
        }
        unmakeMove(state);

        return san;
    }

    function countRepetition(state) {
        var hi = state.hashHi;
        var lo = state.hashLo;
        var count = 1;
        var limit = Math.min(state.history.length, state.halfmoveClock);
        var idx = state.history.length - 1;
        var step;
        for (step = 0; step < limit; step++) {
            var h = state.history[idx - step];
            if (h.hashHi === hi && h.hashLo === lo) {
                count++;
            }
        }
        return count;
    }

    function isInsufficientMaterial(state) {
        var board = state.board;
        var wMinor = 0;
        var bMinor = 0;
        var wBishopColor = -1;
        var bBishopColor = -1;
        var rank, file, sq, p, pType, color;

        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = board[sq];
                if (!p) { continue; }
                pType = p & TYPE_MASK;
                if (pType === KING) { continue; }
                if (pType === PAWN || pType === ROOK || pType === QUEEN) {
                    return false;
                }
                color = p & COLOR_MASK;
                if (pType === KNIGHT) {
                    if (color === WHITE) { wMinor++; } else { bMinor++; }
                } else if (pType === BISHOP) {
                    var sqColor = (rank + file) & 1;
                    if (color === WHITE) {
                        wMinor++;
                        wBishopColor = sqColor;
                    } else {
                        bMinor++;
                        bBishopColor = sqColor;
                    }
                }
                if (wMinor > 1 || bMinor > 1) {
                    return false;
                }
            }
        }

        if (wMinor === 0 && bMinor === 0) { return true; }
        if ((wMinor === 1 && bMinor === 0) || (wMinor === 0 && bMinor === 1)) { return true; }
        // K+B vs K+B on same square color
        if (wMinor === 1 && bMinor === 1 && wBishopColor !== -1 && wBishopColor === bBishopColor) {
            return true;
        }
        return false;
    }

    function getGameStatus(state) {
        var inCheck = isInCheck(state, state.turn);
        if (!hasAnyLegalMove(state)) {
            if (inCheck) {
                return {
                    over: true,
                    result: (state.turn === WHITE) ? '0-1' : '1-0',
                    winner: (state.turn === WHITE) ? BLACK : WHITE,
                    reason: 'checkmate',
                    inCheck: true
                };
            }
            return {
                over: true,
                result: '1/2-1/2',
                winner: 0,
                reason: 'stalemate',
                inCheck: false
            };
        }
        if (state.halfmoveClock >= 100) {
            return {
                over: true,
                result: '1/2-1/2',
                winner: 0,
                reason: 'fifty_move',
                inCheck: inCheck
            };
        }
        if (countRepetition(state) >= 3) {
            return {
                over: true,
                result: '1/2-1/2',
                winner: 0,
                reason: 'threefold',
                inCheck: inCheck
            };
        }
        if (isInsufficientMaterial(state)) {
            return {
                over: true,
                result: '1/2-1/2',
                winner: 0,
                reason: 'insufficient',
                inCheck: inCheck
            };
        }
        return {
            over: false,
            result: '*',
            winner: 0,
            reason: '',
            inCheck: inCheck
        };
    }

    function getCapturedAndMaterial(state) {
        var startCounts = {
            9: 8, 10: 2, 11: 2, 12: 2, 13: 1,
            17: 8, 18: 2, 19: 2, 20: 2, 21: 1
        };
        var liveCounts = {};
        var rank, file, sq, p;
        var whiteMat = 0;
        var blackMat = 0;

        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = state.board[sq];
                if (!p || (p & TYPE_MASK) === KING) { continue; }
                liveCounts[p] = (liveCounts[p] || 0) + 1;
                if ((p & COLOR_MASK) === WHITE) {
                    whiteMat += PIECE_VALUES[p & TYPE_MASK];
                } else {
                    blackMat += PIECE_VALUES[p & TYPE_MASK];
                }
            }
        }

        // Captured arrays: pieces captured BY White (Black pieces missing) and BY Black (White pieces missing)
        var capturedByWhite = [];
        var capturedByBlack = [];
        var order = [QUEEN, ROOK, BISHOP, KNIGHT, PAWN];
        var i, t, wCode, bCode, wDiff, bDiff, k;
        for (i = 0; i < order.length; i++) {
            t = order[i];
            wCode = WHITE | t;
            bCode = BLACK | t;
            bDiff = (startCounts[bCode] || 0) - (liveCounts[bCode] || 0);
            for (k = 0; k < bDiff; k++) {
                capturedByWhite.push(bCode);
            }
            wDiff = (startCounts[wCode] || 0) - (liveCounts[wCode] || 0);
            for (k = 0; k < wDiff; k++) {
                capturedByBlack.push(wCode);
            }
        }

        return {
            capturedByWhite: capturedByWhite,
            capturedByBlack: capturedByBlack,
            diffWhite: Math.round((whiteMat - blackMat) / 100)
        };
    }

    function exportPGN(initialFen, uciMoves, meta) {
        var st = createState(initialFen || START_FEN);
        var headers = [];
        var m = meta || {};
        headers.push('[Event "' + (m.event || 'Kindle Chess Game') + '"]');
        headers.push('[Site "Kindle Scribe"]');
        headers.push('[White "' + (m.white || 'White') + '"]');
        headers.push('[Black "' + (m.black || 'Black') + '"]');
        var resultStr = m.result || '*';
        headers.push('[Result "' + resultStr + '"]');
        if (initialFen && initialFen !== START_FEN) {
            headers.push('[FEN "' + initialFen + '"]');
            headers.push('[SetUp "1"]');
        }

        var tokens = [];
        var i, move, san;
        for (i = 0; i < uciMoves.length; i++) {
            move = uciToMove(st, uciMoves[i]);
            if (!move) { break; }
            san = moveToSAN(st, move);
            if (st.turn === WHITE) {
                tokens.push(st.fullmoveNumber + '. ' + san);
            } else if (i === 0) {
                tokens.push(st.fullmoveNumber + '... ' + san);
            } else {
                tokens.push(san);
            }
            makeMove(st, move);
        }
        tokens.push(resultStr);

        // Wrap movetext at ~76 chars
        var lines = [];
        var cur = '';
        for (i = 0; i < tokens.length; i++) {
            if (cur.length === 0) {
                cur = tokens[i];
            } else if (cur.length + 1 + tokens[i].length <= 76) {
                cur += ' ' + tokens[i];
            } else {
                lines.push(cur);
                cur = tokens[i];
            }
        }
        if (cur.length > 0) {
            lines.push(cur);
        }

        return headers.join('\n') + '\n\n' + lines.join('\n');
    }

    function perft(state, depth) {
        if (depth === 0) {
            return 1;
        }
        var moves = generatePseudoLegalMoves(state, false);
        var nodes = 0;
        var i;
        for (i = 0; i < moves.length; i++) {
            if (makeMove(state, moves[i])) {
                nodes += (depth === 1) ? 1 : perft(state, depth - 1);
            }
            unmakeMove(state);
        }
        return nodes;
    }

    var ChessEngine = {
        EMPTY: EMPTY,
        WHITE: WHITE,
        BLACK: BLACK,
        COLOR_MASK: COLOR_MASK,
        TYPE_MASK: TYPE_MASK,
        PAWN: PAWN,
        KNIGHT: KNIGHT,
        BISHOP: BISHOP,
        ROOK: ROOK,
        QUEEN: QUEEN,
        KING: KING,
        FLAG_NORMAL: FLAG_NORMAL,
        FLAG_EP: FLAG_EP,
        FLAG_CASTLE_K: FLAG_CASTLE_K,
        FLAG_CASTLE_Q: FLAG_CASTLE_Q,
        FLAG_PAWN_TWO: FLAG_PAWN_TWO,
        CASTLE_WK: CASTLE_WK,
        CASTLE_WQ: CASTLE_WQ,
        CASTLE_BK: CASTLE_BK,
        CASTLE_BQ: CASTLE_BQ,
        START_FEN: START_FEN,
        PIECE_VALUES: PIECE_VALUES,
        ZOBRIST: ZOBRIST,

        packMove: packMove,
        moveFrom: moveFrom,
        moveTo: moveTo,
        movePromo: movePromo,
        moveCaptured: moveCaptured,
        moveFlags: moveFlags,
        squareToAlgebraic: squareToAlgebraic,
        algebraicToSquare: algebraicToSquare,

        createState: createState,
        cloneState: cloneState,
        loadFEN: loadFEN,
        toFEN: toFEN,
        isSquareAttacked: isSquareAttacked,
        isInCheck: isInCheck,
        generatePseudoLegalMoves: generatePseudoLegalMoves,
        generateLegalMoves: generateLegalMoves,
        generateLegalMovesFrom: generateLegalMovesFrom,
        hasAnyLegalMove: hasAnyLegalMove,
        makeMove: makeMove,
        unmakeMove: unmakeMove,
        moveToUCI: moveToUCI,
        uciToMove: uciToMove,
        moveToSAN: moveToSAN,
        countRepetition: countRepetition,
        isInsufficientMaterial: isInsufficientMaterial,
        getGameStatus: getGameStatus,
        getCapturedAndMaterial: getCapturedAndMaterial,
        exportPGN: exportPGN,
        perft: perft
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ChessEngine;
    }
    root.ChessEngine = ChessEngine;
}(this));
