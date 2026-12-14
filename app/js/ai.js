(function (root) {
    'use strict';

    var Engine = (typeof module !== 'undefined' && module.exports)
        ? require('./engine')
        : root.ChessEngine;

    var Openings = (typeof module !== 'undefined' && module.exports)
        ? require('./openings')
        : root.ChessOpenings;

    var EMPTY = Engine.EMPTY;
    var WHITE = Engine.WHITE;
    var BLACK = Engine.BLACK;
    var COLOR_MASK = Engine.COLOR_MASK;
    var TYPE_MASK = Engine.TYPE_MASK;
    var PAWN = Engine.PAWN;
    var KNIGHT = Engine.KNIGHT;
    var BISHOP = Engine.BISHOP;
    var ROOK = Engine.ROOK;
    var QUEEN = Engine.QUEEN;
    var KING = Engine.KING;

    var INF = 1000000;
    var MATE_SCORE = 500000;
    var MATE_THRESH = 490000;
    var MAX_PLY = 64;
    var SLICE_BUDGET_MS = 42;
    var SLICE_YIELD_MS = 12;

    var TT_SIZE = 32768;
    var TT_MASK = TT_SIZE - 1;
    var TT_EXACT = 1;
    var TT_LOWER = 2;
    var TT_UPPER = 3;

    // Preallocated fixed-size transposition table (zero GC allocation during search)
    var ttHi = [];
    var ttLo = [];
    var ttDepth = [];
    var ttFlag = [];
    var ttScore = [];
    var ttMove = [];
    (function initTT() {
        var i;
        for (i = 0; i < TT_SIZE; i++) {
            ttHi[i] = 0;
            ttLo[i] = 0;
            ttDepth[i] = 0;
            ttFlag[i] = 0;
            ttScore[i] = 0;
            ttMove[i] = 0;
        }
    }());

    // Killers & history tables
    var killer1 = [];
    var killer2 = [];
    var historyTable = [];
    (function initHeuristics() {
        var i;
        for (i = 0; i < MAX_PLY; i++) {
            killer1[i] = 0;
            killer2[i] = 0;
        }
        for (i = 0; i < 24 * 128; i++) {
            historyTable[i] = 0;
        }
    }());

    var LEVELS = {
        1: {
            id: 1,
            label: 'Beginner',
            maxTimeMs: 120,
            maxDepth: 1,
            useQuiescence: false,
            bookPly: 0,
            softmaxK: 6,
            softmaxTemp: 160,
            blunderProb: 0.22,
            mercyBonus: true
        },
        2: {
            id: 2,
            label: 'Casual',
            maxTimeMs: 250,
            maxDepth: 2,
            useQuiescence: true,
            bookPly: 4,
            softmaxK: 4,
            softmaxTemp: 100,
            blunderProb: 0,
            mercyBonus: false
        },
        3: {
            id: 3,
            label: 'Intermediate',
            maxTimeMs: 900,
            maxDepth: 6,
            useQuiescence: true,
            bookPly: 20,
            softmaxK: 0,
            softmaxTemp: 0,
            blunderProb: 0,
            mercyBonus: false
        },
        4: {
            id: 4,
            label: 'Strong',
            maxTimeMs: 2000,
            maxDepth: 10,
            useQuiescence: true,
            bookPly: 24,
            softmaxK: 0,
            softmaxTemp: 0,
            blunderProb: 0,
            mercyBonus: false
        }
    };

    // Tapered PeSTO piece values (index 1..6: P, N, B, R, Q, K)
    var MG_VAL = [0, 82, 337, 365, 477, 1025, 0];
    var EG_VAL = [0, 94, 281, 297, 512, 936, 0];
    var PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0];

    // PeSTO Piece-Square Tables (rank 0 = rank 8 down to rank 7 = rank 1, White perspective)
    var MG_PST = [
        null,
        // Pawn
        [
             0,   0,   0,   0,   0,   0,  0,   0,
            98, 134,  61,  95,  68, 126, 34, -11,
            -6,   7,  26,  31,  65,  56, 25, -20,
           -14,  13,   6,  21,  23,  12, 17, -23,
           -27,  -2,  -5,  12,  17,   6, 10, -25,
           -26,  -4,  -4, -10,   3,   3, 33, -12,
           -35,  -1, -20, -23, -15,  24, 38, -22,
             0,   0,   0,   0,   0,   0,  0,   0
        ],
        // Knight
        [
           -167, -89, -34, -49,  61, -97, -15, -107,
            -73, -41,  72,  36,  23,  62,   7,  -17,
            -47,  60,  37,  65,  84, 129,  73,   44,
             -9,  17,  19,  53,  37,  69,  18,   22,
            -13,   4,  16,  13,  28,  19,  21,   -8,
            -23,  -9,  12,  10,  19,  17,  25,  -16,
            -29, -53, -12,  -3,  -1,  18, -14,  -19,
           -105, -21, -58, -33, -17, -28, -19,  -23
        ],
        // Bishop
        [
            -29,   4, -82, -37, -25, -42,   7,  -8,
            -26,  16, -18, -13,  30,  59,  18, -47,
            -16,  37,  43,  40,  35,  50,  37,  -2,
             -4,   5,  19,  50,  37,  37,   7,  -2,
             -6,  13,  13,  26,  34,  12,  10,   4,
              0,  15,  15,  15,  14,  27,  18,  10,
              4,  15,  16,   0,   7,  21,  33,   1,
            -33,  -3, -14, -21, -13, -12, -39, -21
        ],
        // Rook
        [
             32,  42,  32,  51, 63,  9,  31,  43,
             27,  32,  58,  62, 80, 67,  26,  44,
             -5,  19,  26,  36, 17, 45,  61,  16,
            -24, -11,   7,  26, 24, 35,  -8, -20,
            -36, -26, -12,  -1,  9, -7,   6, -23,
            -45, -25, -16, -17,  3,  0,  -5, -33,
            -44, -16, -20,  -9, -1, 11,  -6, -71,
            -19, -13,   1,  17, 16,  7, -37, -26
        ],
        // Queen
        [
            -28,   0,  29,  12,  59,  44,  43,  45,
            -24, -39,  -5,   1, -16,  57,  28,  54,
            -13, -17,   7,   8,  29,  56,  47,  57,
            -27, -27, -16, -16,  -1,  17,  -2,   1,
             -9, -26,  -9, -10,  -2,  -4,   3,  -3,
            -14,   2, -11,  -2,  -5,   2,  14,   5,
            -35,  -8,  11,   2,   8,  15,  -3,   1,
             -1, -18,  -9,  10, -15, -25, -31, -50
        ],
        // King
        [
            -65,  23,  16, -15, -56, -34,   2,  13,
             29,  -1, -20,  -7,  -8,  -4, -38, -29,
             -9,  24,   2, -16, -20,   6,  22, -22,
            -17, -20, -12, -27, -30, -25, -14, -36,
            -49,  -1, -27, -39, -46, -44, -33, -51,
            -14, -14, -22, -46, -44, -30, -15, -27,
              1,   7,  -8, -64, -43, -16,   9,   8,
            -15,  36,  12, -54,   8, -28,  24,  14
        ]
    ];

    var EG_PST = [
        null,
        // Pawn
        [
              0,   0,   0,   0,   0,   0,   0,   0,
            178, 173, 158, 134, 147, 132, 165, 187,
             94, 100,  85,  67,  56,  53,  82,  84,
             32,  24,  13,   5,  -2,   4,  17,  17,
             13,   9,  -3,  -7,  -7,  -8,   3,  -1,
              4,   7,  -6,   1,   0,  -5,  -1,  -8,
             13,   8,   8,  10,  13,   0,   2,  -7,
              0,   0,   0,   0,   0,   0,   0,   0
        ],
        // Knight
        [
            -58, -38, -13, -28, -31, -27, -63, -99,
            -25,  -8, -25,  -2,  -9, -25, -24, -52,
            -24, -20,  10,   9,  -1,  -9, -19, -41,
            -17,   3,  22,  22,  22,  11,   8, -18,
            -18,  -6,  16,  25,  16,  17,   4, -18,
            -23,  -3,  -1,  15,  10,  -3, -20, -22,
            -42, -20, -10,  -5,  -2, -20, -23, -44,
            -29, -51, -23, -15, -22, -18, -50, -64
        ],
        // Bishop
        [
            -14, -21, -11,  -8, -7,  -9, -17, -24,
             -8,  -4,   7, -12, -3, -13,  -4, -14,
              2,  -8,   0,  -1, -2,   6,   0,   4,
             -3,   9,  12,   9, 14,  10,   3,   2,
             -6,   3,  13,  19,  7,  10,  -3,  -9,
            -12,  -3,   8,  10, 13,   3,  -7, -15,
            -14, -18,  -7,  -1,  4,  -9, -15, -27,
            -23,  -9, -23,  -5, -9, -16,  -5, -17
        ],
        // Rook
        [
             13, 10, 18, 15, 12,  12,   8,   5,
             11, 13, 13, 11, -3,   3,   8,   3,
              7,  7,  7,  5,  4,  -3,  -5,  -3,
              4,  3, 13,  1,  2,   1,  -1,   2,
              3,  5,  8,  4, -5,  -6,  -8, -11,
             -4,  0, -5, -1, -7, -12,  -8, -16,
             -6, -6,  0,  2, -9,  -9, -11,  -3,
             -9,  2,  3, -1, -5, -13,   4, -20
        ],
        // Queen
        [
             -9,  22,  22,  27,  27,  19,  10,  20,
            -17,  20,  32,  41,  58,  25,  30,   0,
            -20,   6,   9,  49,  47,  35,  19,   9,
              3,  22,  24,  45,  57,  40,  57,  36,
            -18,  28,  19,  47,  31,  34,  39,  23,
            -16, -27,  15,   6,   9,  17,  10,   5,
            -22, -23, -30, -16, -16, -23, -36, -32,
            -33, -28, -22, -43,  -5, -32, -20, -41
        ],
        // King
        [
            -74, -35, -18, -18, -11,  15,   4, -17,
            -12,  17,  14,  17,  17,  38,  23,  11,
             10,  17,  23,  15,  20,  45,  44,  13,
             -8,  22,  24,  27,  26,  33,  26,   3,
            -18,  -4,  21,  24,  27,  23,   9, -11,
            -19,  -3,  11,  21,  23,  16,   7,  -9,
            -27, -11,   4,  13,  14,   4,  -5, -17,
            -53, -34, -21, -11, -28, -14, -24, -43
        ]
    ];

    // Precompute 128-entry PST tables for both WHITE and BLACK
    var MG_TABLE = [];
    var EG_TABLE = [];
    (function initPST() {
        var c, t, rank, file, sq, idx, pstIdx;
        for (c = 0; c <= 23; c++) {
            MG_TABLE[c] = [];
            EG_TABLE[c] = [];
        }
        for (t = PAWN; t <= KING; t++) {
            for (rank = 0; rank < 8; rank++) {
                for (file = 0; file < 8; file++) {
                    sq = (rank << 4) | file;
                    pstIdx = (rank << 3) | file;
                    idx = ((7 - rank) << 3) | file;
                    MG_TABLE[WHITE | t][sq] = MG_VAL[t] + MG_PST[t][pstIdx];
                    EG_TABLE[WHITE | t][sq] = EG_VAL[t] + EG_PST[t][pstIdx];
                    MG_TABLE[BLACK | t][sq] = MG_VAL[t] + MG_PST[t][idx];
                    EG_TABLE[BLACK | t][sq] = EG_VAL[t] + EG_PST[t][idx];
                }
            }
        }
    }());

    var MVV_LVA_VICTIM = [0, 100, 320, 330, 500, 900, 2000];
    var MVV_LVA_ATTACKER = [0, 1, 2, 3, 4, 5, 6];

    function evaluate(state) {
        var board = state.board;
        var mgWhite = 0;
        var egWhite = 0;
        var mgBlack = 0;
        var egBlack = 0;
        var phase = 0;
        var wBishops = 0;
        var bBishops = 0;
        var wPawnFiles = [0, 0, 0, 0, 0, 0, 0, 0];
        var bPawnFiles = [0, 0, 0, 0, 0, 0, 0, 0];
        var wPawnMaxRank = [8, 8, 8, 8, 8, 8, 8, 8];
        var bPawnMinRank = [-1, -1, -1, -1, -1, -1, -1, -1];
        var wRooks = [];
        var bRooks = [];

        var rank, file, sq, p, pType, color;
        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                sq = (rank << 4) | file;
                p = board[sq];
                if (!p) { continue; }
                pType = p & TYPE_MASK;
                color = p & COLOR_MASK;
                phase += PHASE_WEIGHT[pType];

                if (color === WHITE) {
                    mgWhite += MG_TABLE[p][sq];
                    egWhite += EG_TABLE[p][sq];
                    if (pType === BISHOP) { wBishops++; }
                    else if (pType === PAWN) {
                        wPawnFiles[file]++;
                        if (rank < wPawnMaxRank[file]) { wPawnMaxRank[file] = rank; }
                    } else if (pType === ROOK) {
                        wRooks.push(file);
                    }
                } else {
                    mgBlack += MG_TABLE[p][sq];
                    egBlack += EG_TABLE[p][sq];
                    if (pType === BISHOP) { bBishops++; }
                    else if (pType === PAWN) {
                        bPawnFiles[file]++;
                        if (rank > bPawnMinRank[file]) { bPawnMinRank[file] = rank; }
                    } else if (pType === ROOK) {
                        bRooks.push(file);
                    }
                }
            }
        }

        // Bishop pair
        if (wBishops >= 2) { mgWhite += 30; egWhite += 45; }
        if (bBishops >= 2) { mgBlack += 30; egBlack += 45; }

        // Doubled, isolated, passed pawns (lightweight file scan)
        var f, left, right, adv;
        for (f = 0; f < 8; f++) {
            if (wPawnFiles[f] > 1) {
                mgWhite -= 12 * (wPawnFiles[f] - 1);
                egWhite -= 18 * (wPawnFiles[f] - 1);
            }
            if (bPawnFiles[f] > 1) {
                mgBlack -= 12 * (bPawnFiles[f] - 1);
                egBlack -= 18 * (bPawnFiles[f] - 1);
            }
            if (wPawnFiles[f] > 0) {
                left = f > 0 ? wPawnFiles[f - 1] : 0;
                right = f < 7 ? wPawnFiles[f + 1] : 0;
                if (left === 0 && right === 0) {
                    mgWhite -= 14;
                    egWhite -= 16;
                }
                // Passed pawn check
                var blocked = false;
                if (bPawnMinRank[f] >= 0 && bPawnMinRank[f] < wPawnMaxRank[f]) { blocked = true; }
                if (!blocked && f > 0 && bPawnMinRank[f - 1] >= 0 && bPawnMinRank[f - 1] < wPawnMaxRank[f]) { blocked = true; }
                if (!blocked && f < 7 && bPawnMinRank[f + 1] >= 0 && bPawnMinRank[f + 1] < wPawnMaxRank[f]) { blocked = true; }
                if (!blocked) {
                    adv = 7 - wPawnMaxRank[f];
                    mgWhite += adv * 8;
                    egWhite += adv * 18;
                }
            }
            if (bPawnFiles[f] > 0) {
                left = f > 0 ? bPawnFiles[f - 1] : 0;
                right = f < 7 ? bPawnFiles[f + 1] : 0;
                if (left === 0 && right === 0) {
                    mgBlack -= 14;
                    egBlack -= 16;
                }
                var bBlocked = false;
                if (wPawnMaxRank[f] <= 7 && wPawnMaxRank[f] > bPawnMinRank[f]) { bBlocked = true; }
                if (!bBlocked && f > 0 && wPawnMaxRank[f - 1] <= 7 && wPawnMaxRank[f - 1] > bPawnMinRank[f]) { bBlocked = true; }
                if (!bBlocked && f < 7 && wPawnMaxRank[f + 1] <= 7 && wPawnMaxRank[f + 1] > bPawnMinRank[f]) { bBlocked = true; }
                if (!bBlocked) {
                    adv = bPawnMinRank[f];
                    mgBlack += adv * 8;
                    egBlack += adv * 18;
                }
            }
        }

        // Rook on open / semi-open file
        var r;
        for (r = 0; r < wRooks.length; r++) {
            f = wRooks[r];
            if (wPawnFiles[f] === 0) {
                mgWhite += (bPawnFiles[f] === 0) ? 22 : 12;
                egWhite += (bPawnFiles[f] === 0) ? 16 : 8;
            }
        }
        for (r = 0; r < bRooks.length; r++) {
            f = bRooks[r];
            if (bPawnFiles[f] === 0) {
                mgBlack += (wPawnFiles[f] === 0) ? 22 : 12;
                egBlack += (wPawnFiles[f] === 0) ? 16 : 8;
            }
        }

        // King pawn shield (middlegame)
        var wk = state.kings[WHITE];
        var wkRank = wk >>> 4;
        var wkFile = wk & 7;
        if (wkRank >= 6) {
            for (f = Math.max(0, wkFile - 1); f <= Math.min(7, wkFile + 1); f++) {
                if (board[(6 << 4) | f] === (WHITE | PAWN)) { mgWhite += 12; }
                else if (board[(5 << 4) | f] === (WHITE | PAWN)) { mgWhite += 6; }
            }
        }
        var bk = state.kings[BLACK];
        var bkRank = bk >>> 4;
        var bkFile = bk & 7;
        if (bkRank <= 1) {
            for (f = Math.max(0, bkFile - 1); f <= Math.min(7, bkFile + 1); f++) {
                if (board[(1 << 4) | f] === (BLACK | PAWN)) { mgBlack += 12; }
                else if (board[(2 << 4) | f] === (BLACK | PAWN)) { mgBlack += 6; }
            }
        }

        // Tempo bonus
        if (state.turn === WHITE) {
            mgWhite += 10;
            egWhite += 6;
        } else {
            mgBlack += 10;
            egBlack += 6;
        }

        if (phase > 24) { phase = 24; }
        var mgScore = mgWhite - mgBlack;
        var egScore = egWhite - egBlack;
        var score = Math.round(((mgScore * phase) + (egScore * (24 - phase))) / 24);
        return (state.turn === WHITE) ? score : -score;
    }

    function hasNonPawnMaterial(state, color) {
        var board = state.board;
        var rank, file, p, t;
        for (rank = 0; rank < 8; rank++) {
            for (file = 0; file < 8; file++) {
                p = board[(rank << 4) | file];
                if (p && (p & COLOR_MASK) === color) {
                    t = p & TYPE_MASK;
                    if (t >= KNIGHT && t <= QUEEN) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    function isRepetitionInSearch(state) {
        var hi = state.hashHi;
        var lo = state.hashLo;
        var limit = Math.min(state.history.length, state.halfmoveClock);
        var idx = state.history.length - 1;
        var step;
        for (step = 1; step < limit; step += 2) {
            var h = state.history[idx - step];
            if (h.hashHi === hi && h.hashLo === lo) {
                return true;
            }
        }
        return false;
    }

    function scoreMoves(state, moves, ttBest, ply) {
        var scores = [];
        var board = state.board;
        var k1 = (ply < MAX_PLY) ? killer1[ply] : 0;
        var k2 = (ply < MAX_PLY) ? killer2[ply] : 0;
        var i, m, cap, promo, from, to, att, s;
        for (i = 0; i < moves.length; i++) {
            m = moves[i];
            if (m === ttBest) {
                scores[i] = 10000000;
                continue;
            }
            cap = (m >>> 17) & 31;
            promo = (m >>> 14) & 7;
            if (cap || promo) {
                from = m & 127;
                att = board[from] & TYPE_MASK;
                s = 1000000 + (cap ? (MVV_LVA_VICTIM[cap & TYPE_MASK] * 10 - MVV_LVA_ATTACKER[att]) : 0);
                if (promo) { s += MVV_LVA_VICTIM[promo]; }
                scores[i] = s;
            } else if (m === k1) {
                scores[i] = 900000;
            } else if (m === k2) {
                scores[i] = 800000;
            } else {
                from = m & 127;
                to = (m >>> 7) & 127;
                scores[i] = historyTable[(board[from] << 7) | to];
            }
        }
        return scores;
    }

    function pickBestMove(moves, scores, startIdx) {
        var bestIdx = startIdx;
        var bestScore = scores[startIdx];
        var i;
        for (i = startIdx + 1; i < moves.length; i++) {
            if (scores[i] > bestScore) {
                bestScore = scores[i];
                bestIdx = i;
            }
        }
        if (bestIdx !== startIdx) {
            var tmpM = moves[startIdx];
            moves[startIdx] = moves[bestIdx];
            moves[bestIdx] = tmpM;
            var tmpS = scores[startIdx];
            scores[startIdx] = scores[bestIdx];
            scores[bestIdx] = tmpS;
        }
        return moves[startIdx];
    }

    function toTTScore(score, ply) {
        if (score >= MATE_THRESH) { return score + ply; }
        if (score <= -MATE_THRESH) { return score - ply; }
        return score;
    }

    function fromTTScore(score, ply) {
        if (score >= MATE_THRESH) { return score - ply; }
        if (score <= -MATE_THRESH) { return score + ply; }
        return score;
    }

    function clearHeuristics() {
        var i;
        for (i = 0; i < MAX_PLY; i++) {
            killer1[i] = 0;
            killer2[i] = 0;
        }
        for (i = 0; i < 24 * 128; i++) {
            historyTable[i] = (historyTable[i] >> 2);
        }
    }

    function createSearchJob(srcState, options) {
        var opts = options || {};
        var lvl = LEVELS[opts.level] || LEVELS[3];
        var maxTimeMs = (typeof opts.maxTimeMs === 'number') ? opts.maxTimeMs : lvl.maxTimeMs;
        var maxDepth = (typeof opts.maxDepth === 'number') ? opts.maxDepth : lvl.maxDepth;
        var useQuiescence = (typeof opts.useQuiescence === 'boolean') ? opts.useQuiescence : !!lvl.useQuiescence;
        var bookPly = (typeof opts.bookPly === 'number') ? opts.bookPly : lvl.bookPly;
        var softmaxK = (typeof opts.softmaxK === 'number') ? opts.softmaxK : (lvl.softmaxK || 0);
        var softmaxTemp = (typeof opts.softmaxTemp === 'number') ? opts.softmaxTemp : (lvl.softmaxTemp || 0);
        var blunderProb = (typeof opts.blunderProb === 'number') ? opts.blunderProb : (lvl.blunderProb || 0);
        var mercyBonus = (typeof opts.mercyBonus === 'boolean') ? opts.mercyBonus : !!lvl.mercyBonus;
        var sliceBudgetMs = (typeof opts.sliceBudgetMs === 'number' && opts.sliceBudgetMs > 0) ? opts.sliceBudgetMs : SLICE_BUDGET_MS;

        var state = Engine.cloneState(srcState);
        var now = Date.now();

        return {
            state: state,
            level: lvl.id,
            maxTimeMs: maxTimeMs,
            maxDepth: maxDepth,
            useQuiescence: useQuiescence,
            bookPly: bookPly,
            softmaxK: softmaxK,
            softmaxTemp: softmaxTemp,
            blunderProb: blunderProb,
            mercyBonus: mercyBonus,
            sliceBudgetMs: sliceBudgetMs,
            startTime: now,
            totalDeadline: now + maxTimeMs,
            sliceDeadline: now + sliceBudgetMs,
            maxSliceMs: 0,
            nodes: 0,
            rootRetries: 0,
            sliceCount: 0,
            maxSlices: Math.ceil(maxTimeMs / 10) + 40,
            aborted: false,
            cancelled: false,
            done: false,
            timerId: null,
            curDepth: 1,
            rootMoves: [],
            rootScores: [],
            rootIdx: 0,
            depthBestMove: 0,
            depthBestScore: -INF,
            alpha: -INF,
            beta: INF,
            bestMove: 0,
            bestScore: 0,
            completedDepth: 0
        };
    }

    function checkTime(job) {
        if (job.cancelled) {
            job.aborted = true;
            return true;
        }
        if ((job.nodes & 63) === 0) {
            var now = Date.now();
            if (now >= job.sliceDeadline || now >= job.totalDeadline) {
                job.aborted = true;
                return true;
            }
        }
        return false;
    }

    function quiescence(job, alpha, beta, ply) {
        job.nodes++;
        if (checkTime(job)) {
            return 0;
        }

        var state = job.state;
        var standPat = evaluate(state);
        if (ply >= MAX_PLY - 1) {
            return standPat;
        }
        if (standPat >= beta) {
            return beta;
        }
        if (alpha < standPat) {
            alpha = standPat;
        }

        var moves = Engine.generatePseudoLegalMoves(state, true);
        var scores = scoreMoves(state, moves, 0, ply);
        var i, m, score;
        for (i = 0; i < moves.length; i++) {
            m = pickBestMove(moves, scores, i);
            // Delta pruning for simple captures
            var cap = (m >>> 17) & 31;
            var promo = (m >>> 14) & 7;
            if (!promo && cap && standPat + MVV_LVA_VICTIM[cap & TYPE_MASK] + 200 < alpha) {
                continue;
            }
            if (!Engine.makeMove(state, m)) {
                Engine.unmakeMove(state);
                continue;
            }
            score = -quiescence(job, -beta, -alpha, ply + 1);
            Engine.unmakeMove(state);
            if (job.aborted) {
                return 0;
            }
            if (score >= beta) {
                return beta;
            }
            if (score > alpha) {
                alpha = score;
            }
        }
        return alpha;
    }

    function negamax(job, depth, alpha, beta, ply, allowNull) {
        job.nodes++;
        if (checkTime(job)) {
            return 0;
        }

        var state = job.state;
        if (state.halfmoveClock >= 100 || isRepetitionInSearch(state)) {
            return 0;
        }

        if (ply >= MAX_PLY - 1) {
            return evaluate(state);
        }

        var inCheck = Engine.isInCheck(state, state.turn);
        if (inCheck && job.useQuiescence && depth < 12) {
            depth++;
        }

        if (depth <= 0) {
            return job.useQuiescence ? quiescence(job, alpha, beta, ply) : evaluate(state);
        }

        var isPv = (beta - alpha) > 1;
        var origAlpha = alpha;
        var ttIdx = (state.hashLo ^ state.hashHi) & TT_MASK;
        var ttBest = 0;

        if (ttFlag[ttIdx] !== 0 && ttHi[ttIdx] === state.hashHi && ttLo[ttIdx] === state.hashLo) {
            ttBest = ttMove[ttIdx];
            if (!isPv && ttDepth[ttIdx] >= depth) {
                var ttVal = fromTTScore(ttScore[ttIdx], ply);
                var f = ttFlag[ttIdx];
                if (f === TT_EXACT) { return ttVal; }
                if (f === TT_LOWER && ttVal >= beta) { return ttVal; }
                if (f === TT_UPPER && ttVal <= alpha) { return ttVal; }
            }
        }

        // Null-move pruning
        if (allowNull && !isPv && !inCheck && depth >= 3 && hasNonPawnMaterial(state, state.turn)) {
            var prevEp = state.epSquare;
            var prevHi = state.hashHi;
            var prevLo = state.hashLo;
            var Z = Engine.ZOBRIST;
            if (prevEp !== -1) {
                state.hashHi = (state.hashHi ^ Z.epHi[prevEp & 7]) >>> 0;
                state.hashLo = (state.hashLo ^ Z.epLo[prevEp & 7]) >>> 0;
            }
            state.epSquare = -1;
            state.turn = (state.turn === WHITE) ? BLACK : WHITE;
            state.hashHi = (state.hashHi ^ Z.sideHi) >>> 0;
            state.hashLo = (state.hashLo ^ Z.sideLo) >>> 0;

            var R = depth >= 6 ? 3 : 2;
            var nullScore = -negamax(job, depth - 1 - R, -beta, -beta + 1, ply + 1, false);

            state.turn = (state.turn === WHITE) ? BLACK : WHITE;
            state.epSquare = prevEp;
            state.hashHi = prevHi;
            state.hashLo = prevLo;

            if (job.aborted) {
                return 0;
            }
            if (nullScore >= beta) {
                return beta;
            }
        }

        var moves = Engine.generatePseudoLegalMoves(state, false);
        var scores = scoreMoves(state, moves, ttBest, ply);
        var legalCount = 0;
        var bestMove = 0;
        var bestScore = -INF;
        var i, m, score, newDepth;

        for (i = 0; i < moves.length; i++) {
            m = pickBestMove(moves, scores, i);
            if (!Engine.makeMove(state, m)) {
                Engine.unmakeMove(state);
                continue;
            }
            legalCount++;

            if (legalCount === 1) {
                score = -negamax(job, depth - 1, -beta, -alpha, ply + 1, true);
            } else {
                // Late Move Reductions on quiet non-check moves
                var cap = (m >>> 17) & 31;
                var promo = (m >>> 14) & 7;
                newDepth = depth - 1;
                if (depth >= 3 && legalCount >= 4 && !inCheck && !cap && !promo && !Engine.isInCheck(state, state.turn)) {
                    var red = (legalCount >= 8 && depth >= 5) ? 2 : 1;
                    score = -negamax(job, newDepth - red, -alpha - 1, -alpha, ply + 1, true);
                } else {
                    score = alpha + 1;
                }
                if (!job.aborted && score > alpha) {
                    score = -negamax(job, newDepth, -alpha - 1, -alpha, ply + 1, true);
                    if (!job.aborted && score > alpha && score < beta) {
                        score = -negamax(job, newDepth, -beta, -alpha, ply + 1, true);
                    }
                }
            }

            Engine.unmakeMove(state);
            if (job.aborted) {
                return 0;
            }

            if (score > bestScore) {
                bestScore = score;
                bestMove = m;
                if (score > alpha) {
                    alpha = score;
                    if (alpha >= beta) {
                        var isQuiet = (((m >>> 17) & 31) === 0) && (((m >>> 14) & 7) === 0);
                        if (isQuiet && ply < MAX_PLY) {
                            if (killer1[ply] !== m) {
                                killer2[ply] = killer1[ply];
                                killer1[ply] = m;
                            }
                            var hIdx = (state.board[m & 127] << 7) | ((m >>> 7) & 127);
                            historyTable[hIdx] += depth * depth;
                            if (historyTable[hIdx] > 500000) {
                                historyTable[hIdx] = 500000;
                            }
                        }
                        break;
                    }
                }
            }
        }

        if (legalCount === 0) {
            return inCheck ? (-MATE_SCORE + ply) : 0;
        }

        // Store in TT
        var flag = TT_EXACT;
        if (bestScore <= origAlpha) { flag = TT_UPPER; }
        else if (bestScore >= beta) { flag = TT_LOWER; }

        ttHi[ttIdx] = state.hashHi;
        ttLo[ttIdx] = state.hashLo;
        ttDepth[ttIdx] = depth;
        ttFlag[ttIdx] = flag;
        ttScore[ttIdx] = toTTScore(bestScore, ply);
        ttMove[ttIdx] = bestMove;

        return bestScore;
    }

    function sortRootMoves(job) {
        var moves = job.rootMoves;
        var bestM = job.bestMove;
        var scores = [];
        var i, m, cap, promo;
        for (i = 0; i < moves.length; i++) {
            m = moves[i];
            if (m === bestM) {
                scores[i] = 100000000;
            } else if (job.rootScores[i] !== undefined) {
                scores[i] = job.rootScores[i] + 50000000;
            } else {
                cap = (m >>> 17) & 31;
                promo = (m >>> 14) & 7;
                scores[i] = (cap ? MVV_LVA_VICTIM[cap & TYPE_MASK] * 10 : 0) + (promo ? 9000 : 0);
            }
        }
        // Selection sort (small array <= 60 moves)
        var j, maxIdx, tmp;
        for (i = 0; i < moves.length - 1; i++) {
            maxIdx = i;
            for (j = i + 1; j < moves.length; j++) {
                if (scores[j] > scores[maxIdx]) {
                    maxIdx = j;
                }
            }
            if (maxIdx !== i) {
                tmp = moves[i]; moves[i] = moves[maxIdx]; moves[maxIdx] = tmp;
                tmp = scores[i]; scores[i] = scores[maxIdx]; scores[maxIdx] = tmp;
            }
        }
        job.rootScores = [];
    }

    function applyDifficultySelection(job) {
        if (!job.softmaxTemp && !job.blunderProb) {
            return job.bestMove;
        }
        var moves = job.rootMoves;
        if (moves.length <= 1) {
            return job.bestMove;
        }
        if (job.lastCompletedPairs && job.lastCompletedPairs.length > 1) {
            var pairs = job.lastCompletedPairs.slice(0);
            pairs.sort(function (a, b) { return b.score - a.score; });

            // On Casual+ (no blunderProb), never skip a forced mate
            if (pairs[0].score >= MATE_THRESH && job.blunderProb <= 0) {
                return pairs[0].move;
            }

            // Exclude immediate forced-mate blunders if safer moves exist
            var safePairs = [];
            var i;
            if (pairs[0].score > -MATE_THRESH) {
                for (i = 0; i < pairs.length; i++) {
                    if (pairs[i].score > -MATE_THRESH) {
                        safePairs.push(pairs[i]);
                    }
                }
            }
            if (safePairs.length === 0) {
                safePairs = pairs;
            }
            if (safePairs.length === 1) {
                return safePairs[0].move;
            }

            var kLimit = job.softmaxK || 4;
            var temp = job.softmaxTemp || 100;
            var blunder = job.blunderProb || 0;

            // Comeback softening when Beginner AI is already ahead by a minor piece or more
            if (job.mercyBonus && evaluate(job.state) >= 300) {
                kLimit += 4;
                temp += 80;
                blunder = Math.min(0.40, blunder + 0.12);
            }

            if (blunder > 0 && safePairs.length >= 3 && Math.random() < blunder) {
                var blunderEnd = Math.min(safePairs.length, kLimit + 4);
                var blunderPool = [];
                for (i = 1; i < blunderEnd; i++) {
                    if (safePairs[0].score - safePairs[i].score <= 550) {
                        blunderPool.push(safePairs[i].move);
                    }
                }
                if (blunderPool.length === 0) {
                    blunderPool.push(safePairs[1].move);
                    if (safePairs.length > 2) {
                        blunderPool.push(safePairs[2].move);
                    }
                }
                return blunderPool[Math.floor(Math.random() * blunderPool.length)];
            }

            // Top-K Softmax weighted sampling
            var topCount = Math.min(kLimit, safePairs.length);
            var bestScore = safePairs[0].score;
            var weights = [];
            var totalW = 0;
            var w;
            for (i = 0; i < topCount; i++) {
                w = Math.exp((safePairs[i].score - bestScore) / temp);
                weights.push(w);
                totalW += w;
            }
            if (totalW > 0) {
                var r = Math.random() * totalW;
                var acc = 0;
                for (i = 0; i < topCount; i++) {
                    acc += weights[i];
                    if (r <= acc) {
                        return safePairs[i].move;
                    }
                }
            }
            return safePairs[0].move;
        }
        return job.bestMove;
    }

    function finishJob(job, onDone, source) {
        if (job.done || job.cancelled) {
            return;
        }
        job.done = true;
        if (job.timerId) {
            clearTimeout(job.timerId);
            job.timerId = null;
        }
        var chosen = (source === 'book') ? job.bestMove : applyDifficultySelection(job);
        if (onDone) {
            onDone({
                move: chosen,
                uci: chosen ? Engine.moveToUCI(chosen) : '',
                score: job.bestScore,
                depth: job.completedDepth,
                nodes: job.nodes,
                maxSliceMs: job.maxSliceMs,
                source: source || 'search',
                elapsedMs: Date.now() - job.startTime
            });
        }
    }

    function seedBestMove(job) {
        var state = job.state;
        var moves = job.rootMoves;
        var bestM = moves[0];
        var bestS = -INF;
        var pairs = [];
        var i, m, s, st;
        for (i = 0; i < moves.length; i++) {
            m = moves[i];
            Engine.makeMove(state, m);
            if (!Engine.hasAnyLegalMove(state)) {
                s = Engine.isInCheck(state, state.turn) ? (MATE_SCORE - 1) : 0;
            } else if (state.halfmoveClock >= 100 || isRepetitionInSearch(state)) {
                s = 0;
            } else {
                s = -evaluate(state);
            }
            Engine.unmakeMove(state);
            job.rootScores[i] = s;
            pairs.push({ move: m, score: s });
            if (s > bestS) {
                bestS = s;
                bestM = m;
            }
        }
        job.bestMove = bestM;
        job.bestScore = bestS;
        job.lastCompletedPairs = pairs;
    }

    function runSlice(job, onDone) {
        if (job.cancelled || job.done) {
            return;
        }
        var sliceStart = Date.now();
        function recordSlice() {
            var dur = Date.now() - sliceStart;
            if (dur > job.maxSliceMs) {
                job.maxSliceMs = dur;
            }
        }
        try {
            job.sliceCount++;
            if (sliceStart >= job.totalDeadline || job.sliceCount > job.maxSlices) {
                finishJob(job, onDone, 'search');
                return;
            }

            var budget = (job.rootRetries > 0)
                ? Math.min(75, Math.round(job.sliceBudgetMs * 1.6))
                : job.sliceBudgetMs;
            job.sliceDeadline = Math.min(job.totalDeadline, sliceStart + budget);
            job.aborted = false;

            var state = job.state;
            while (job.curDepth <= job.maxDepth) {
                if (job.rootIdx === 0) {
                    sortRootMoves(job);
                    job.depthBestMove = 0;
                    job.depthBestScore = -INF;
                    job.alpha = -INF;
                    job.beta = INF;
                    job.curPairs = [];
                }

                while (job.rootIdx < job.rootMoves.length) {
                    var m = job.rootMoves[job.rootIdx];
                    var score;
                    var fullWindow = (job.rootIdx === 0) || (job.softmaxTemp > 0) || (job.blunderProb > 0);
                    Engine.makeMove(state, m);
                    if (fullWindow) {
                        score = -negamax(job, job.curDepth - 1, -INF, INF, 1, true);
                    } else {
                        score = -negamax(job, job.curDepth - 1, -job.alpha - 1, -job.alpha, 1, true);
                        if (!job.aborted && score > job.alpha && score < job.beta) {
                            score = -negamax(job, job.curDepth - 1, -job.beta, -job.alpha, 1, true);
                        }
                    }
                    Engine.unmakeMove(state);

                    if (job.aborted) {
                        recordSlice();
                        if (Date.now() >= job.totalDeadline || job.sliceCount >= job.maxSlices) {
                            finishJob(job, onDone, 'search');
                            return;
                        }
                        job.rootRetries++;
                        if (job.completedDepth >= 1 && job.rootRetries >= 6) {
                            finishJob(job, onDone, 'search');
                            return;
                        }
                        if (job.completedDepth === 0 && job.rootRetries >= 2) {
                            // Guarantee Depth 1 forward progress on slow CPUs by falling back to static seed score
                            var fallbackScore = (typeof job.rootScores[job.rootIdx] === 'number') ? job.rootScores[job.rootIdx] : 0;
                            job.curPairs.push({ move: m, score: fallbackScore });
                            if (fallbackScore > job.depthBestScore) {
                                job.depthBestScore = fallbackScore;
                                job.depthBestMove = m;
                            }
                            job.rootIdx++;
                            job.rootRetries = 0;
                            continue;
                        }
                        // Yield to event loop and resume at this exact rootIdx
                        job.timerId = setTimeout(function () {
                            runSlice(job, onDone);
                        }, SLICE_YIELD_MS);
                        return;
                    }

                    job.rootRetries = 0;
                    job.rootScores[job.rootIdx] = score;
                    job.curPairs.push({ move: m, score: score });
                    if (score > job.depthBestScore) {
                        job.depthBestScore = score;
                        job.depthBestMove = m;
                        if (job.completedDepth === 0 && job.curDepth === 1) {
                            job.bestMove = m;
                            job.bestScore = score;
                        }
                    }
                    if (score > job.alpha) {
                        job.alpha = score;
                    }
                    job.rootIdx++;
                }

                // Completed full depth!
                if (job.depthBestMove) {
                    job.bestMove = job.depthBestMove;
                    job.bestScore = job.depthBestScore;
                    job.completedDepth = job.curDepth;
                    job.lastCompletedPairs = job.curPairs;
                }

                // Stop early if forced mate found at shallow depth
                if (job.bestScore >= MATE_THRESH && job.curDepth >= 2) {
                    recordSlice();
                    finishJob(job, onDone, 'search');
                    return;
                }

                job.curDepth++;
                job.rootIdx = 0;
                job.rootRetries = 0;

                if (Date.now() >= job.totalDeadline || job.sliceCount >= job.maxSlices) {
                    recordSlice();
                    finishJob(job, onDone, 'search');
                    return;
                }
            }

            recordSlice();
            finishJob(job, onDone, 'search');
        } catch (e) {
            finishJob(job, onDone, 'error');
        }
    }

    function searchAsync(srcState, options, onDone) {
        var opts = options || {};
        var job = createSearchJob(srcState, opts);
        var legal = Engine.generateLegalMoves(job.state, false);

        if (legal.length === 0) {
            job.timerId = setTimeout(function () {
                finishJob(job, onDone, 'none');
            }, 10);
            return {
                cancel: function () {
                    job.cancelled = true;
                    if (job.timerId) { clearTimeout(job.timerId); job.timerId = null; }
                }
            };
        }

        job.rootMoves = legal;
        job.bestMove = legal[0];

        // Check opening book unless disabled
        if (opts.useBook !== false && Openings && job.bookPly > 0) {
            var bookHit = Openings.probe(job.state, job.bookPly, job.level >= 3);
            if (bookHit && bookHit.move) {
                job.bestMove = bookHit.move;
                job.bestScore = 0;
                job.completedDepth = 0;
                job.timerId = setTimeout(function () {
                    finishJob(job, onDone, 'book');
                }, 80);
                return {
                    cancel: function () {
                        job.cancelled = true;
                        if (job.timerId) { clearTimeout(job.timerId); job.timerId = null; }
                    }
                };
            }
        }

        if (legal.length === 1) {
            job.timerId = setTimeout(function () {
                finishJob(job, onDone, 'forced');
            }, 60);
            return {
                cancel: function () {
                    job.cancelled = true;
                    if (job.timerId) { clearTimeout(job.timerId); job.timerId = null; }
                }
            };
        }

        clearHeuristics();

        // Yield ~45ms so the user's move paints cleanly on e-ink before AI work starts
        job.timerId = setTimeout(function () {
            seedBestMove(job);
            job.startTime = Date.now();
            job.totalDeadline = job.startTime + job.maxTimeMs;
            runSlice(job, onDone);
        }, 45);

        return {
            cancel: function () {
                job.cancelled = true;
                if (job.timerId) {
                    clearTimeout(job.timerId);
                    job.timerId = null;
                }
            }
        };
    }

    function hintAsync(srcState, onDone) {
        return searchAsync(srcState, {
            level: 4,
            maxTimeMs: 500,
            maxDepth: 6,
            useQuiescence: true,
            bookPly: 20,
            softmaxK: 0,
            softmaxTemp: 0,
            blunderProb: 0,
            mercyBonus: false
        }, onDone);
    }

    function shouldAcceptDraw(state, aiColor) {
        if (state.history.length < 24) {
            return false;
        }
        var scoreFromTurn = evaluate(state);
        var scoreForAI = (state.turn === aiColor) ? scoreFromTurn : -scoreFromTurn;
        // Accept if AI is equal or worse (<= +20 cp)
        return scoreForAI <= 20;
    }

    var ChessAI = {
        LEVELS: LEVELS,
        evaluate: evaluate,
        searchAsync: searchAsync,
        hintAsync: hintAsync,
        shouldAcceptDraw: shouldAcceptDraw
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ChessAI;
    }
    root.ChessAI = ChessAI;
}(this));
