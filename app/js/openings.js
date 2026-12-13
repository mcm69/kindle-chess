(function (root) {
    'use strict';

    var Engine = (typeof module !== 'undefined' && module.exports)
        ? require('./engine')
        : root.ChessEngine;

    // Compact ECO lines: [space-separated UCI moves, weight, opening name]
    var LINES = [
        // Italian Game & Two Knights & Evans
        ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d4 e5d4', 10, 'Italian Game: Giuoco Piano'],
        ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 c2c3 d7d6', 9, 'Italian Game: Giuoco Pianissimo'],
        ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3 b4a5', 4, 'Italian Game: Evans Gambit'],
        ['e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8e7 e1g1 e8g8', 8, 'Two Knights Defense'],
        ['e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 c6a5', 6, 'Two Knights: Fried Liver Line'],

        // Ruy Lopez
        ['e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7', 12, 'Ruy Lopez: Closed'],
        ['e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 b7b5 a4b3', 9, 'Ruy Lopez: Morphy Defense'],
        ['e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6 e1g1 f7f6', 5, 'Ruy Lopez: Exchange Variation'],
        ['e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4 d2d4 e4d6', 7, 'Ruy Lopez: Berlin Defense'],
        ['e2e4 e7e5 g1f3 b8c6 f1b5 f7f5 d2d3 f5e4 d3e4 g8f6', 3, 'Ruy Lopez: Schliemann'],

        // Scotch, Petrov, Vienna, King's Gambit
        ['e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 f8c5 c1e3 d8f6', 7, 'Scotch Game'],
        ['e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6', 6, 'Scotch: Classical'],
        ['e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5', 8, 'Petrov Defense'],
        ['e2e4 e7e5 g1f3 g8f6 d2d4 f6e4 f1d3 d7d5 f3e5 b8d7', 6, 'Petrov: Steinitz Attack'],
        ['e2e4 e7e5 b1c3 g8f6 f1c4 f6e4 d1h5 e4d6 c4b3 b8c6', 5, 'Vienna Game'],
        ['e2e4 e7e5 b1c3 b8c6 g2g3 f8c5 f1g2 g8f6 d2d3 d7d6', 5, 'Vienna: Mieses'],
        ['e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 h2h4 g5g4 f3e5 g8f6', 3, 'Kings Gambit Accepted'],
        ['e2e4 e7e5 g1f3 d7d6 d2d4 e5d4 f3d4 g8f6 b1c3 f8e7', 5, 'Philidor Defense'],

        // Sicilian Defense
        ['e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6', 14, 'Sicilian: Najdorf'],
        ['e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6', 9, 'Sicilian: Dragon'],
        ['e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 b8c6', 8, 'Sicilian: Classical'],
        ['e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5', 7, 'Sicilian: Sveshnikov'],
        ['e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g7g6 c2c4 f8g7', 5, 'Sicilian: Accelerated Dragon'],
        ['e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6 b1c3 d8c7', 8, 'Sicilian: Taimanov'],
        ['e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6 f1d3 g8f6', 6, 'Sicilian: Kan'],
        ['e2e4 c7c5 c2c3 g8f6 e4e5 f6d5 d2d4 c5d4 c3d4 d7d6', 7, 'Sicilian: Alapin'],
        ['e2e4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7 d2d3 d7d6', 6, 'Sicilian: Closed'],
        ['e2e4 c7c5 g1f3 d7d6 f1b5 c8d7 b5d7 d8d7 e1g1 b8c6', 6, 'Sicilian: Moscow'],
        ['e2e4 c7c5 g1f3 b8c6 f1b5 g7g6 e1g1 f8g7 c2c3 e7e5', 6, 'Sicilian: Rossolimo'],

        // French Defense
        ['e2e4 e7e6 d2d4 d7d5 b1c3 f8b4 e4e5 c7c5 a2a3 b4c3', 10, 'French: Winawer'],
        ['e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7 e4e5 f6d7', 8, 'French: Classical'],
        ['e2e4 e7e6 d2d4 d7d5 b1d2 g8f6 e4e5 f6d7 f1d3 c7c5', 8, 'French: Tarrasch'],
        ['e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6', 8, 'French: Advance'],
        ['e2e4 e7e6 d2d4 d7d5 e4d5 e6d5 g1f3 g8f6 f1d3 f8d6', 6, 'French: Exchange'],

        // Caro-Kann, Scandinavian, Pirc, Alekhine
        ['e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6', 10, 'Caro-Kann: Classical'],
        ['e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6 f1e2 c6c5', 8, 'Caro-Kann: Advance'],
        ['e2e4 c7c6 d2d4 d7d5 e4d5 c6d5 c2c4 g8f6 b1c3 b8c6', 6, 'Caro-Kann: Panov'],
        ['e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4f6 e7f6', 6, 'Caro-Kann: Korchnoi'],
        ['e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6 g1f3 c8f5', 6, 'Scandinavian Defense'],
        ['e2e4 d7d5 e4d5 g8f6 d2d4 f6d5 g1f3 g7g6 f1e2 f8g7', 5, 'Scandinavian: Modern'],
        ['e2e4 d7d6 d2d4 g8f6 b1c3 g7g6 g1f3 f8g7 f1e2 e8g8', 6, 'Pirc Defense'],
        ['e2e4 g8f6 e4e5 f6d5 d2d4 d7d6 g1f3 c8g4 f1e2 e7e6', 5, 'Alekhine Defense'],

        // Queens Gambit Declined, Slav, Accepted, Catalan
        ['d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8', 12, 'Queens Gambit Declined'],
        ['d2d4 d7d5 c2c4 e7e6 g1f3 g8f6 b1c3 f8b4 c1g5 d5c4', 8, 'QGD: Ragozin'],
        ['d2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5', 10, 'Slav Defense'],
        ['d2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 e7e6 e2e3 b8d7', 9, 'Semi-Slav Defense'],
        ['d2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6 f1c4 c7c5', 7, 'Queens Gambit Accepted'],
        ['d2d4 d7d5 c2c4 e7e6 g1f3 g8f6 g2g3 f8e7 f1g2 e8g8', 9, 'Catalan Opening'],

        // Indian Defenses (Nimzo, Queens Indian, Kings Indian, Grunfeld, Benoni)
        ['d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5', 12, 'Nimzo-Indian: Rubinstein'],
        ['d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 d1c2 e8g8 a2a3 b4c3', 8, 'Nimzo-Indian: Classical'],
        ['d2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7', 7, 'Queens Indian Defense'],
        ['d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8', 11, 'Kings Indian: Classical'],
        ['d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 f2f3 e8g8', 7, 'Kings Indian: Samisch'],
        ['d2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5 e2e4 d5c3', 8, 'Grunfeld Defense'],
        ['d2d4 g8f6 c2c4 c7c5 d4d5 e7e6 b1c3 e6d5 c4d5 d7d6', 5, 'Modern Benoni'],
        ['d2d4 f7f5 g2g3 g8f6 f1g2 e7e6 g1f3 f8e7 e1g1 e8g8', 4, 'Dutch Defense'],

        // London System, Trompowsky, Colle
        ['d2d4 d7d5 c1f4 g8f6 e2e3 e7e6 g1f3 c7c5 c2c3 b8c6', 9, 'London System'],
        ['d2d4 g8f6 c1f4 g7g6 e2e3 f8g7 g1f3 e8g8 f1e2 d7d6', 7, 'London System vs KID'],
        ['d2d4 g8f6 c1g5 f6e4 g5f4 d7d5 e2e3 c7c5 f1d3 e4f6', 5, 'Trompowsky Attack'],

        // English, Reti, Bird
        ['c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5 c4d5 f6d5', 9, 'English: Reversed Sicilian'],
        ['c2c4 g8f6 b1c3 e7e6 g1f3 d7d5 d2d4 f8e7 c1g5 e8g8', 7, 'English: Four Knights'],
        ['c2c4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7 g1f3 e7e5', 6, 'English: Symmetrical'],
        ['g1f3 d7d5 g2g3 g8f6 f1g2 c7c6 e1g1 c8f5 d2d3 e7e6', 7, 'Reti Opening'],
        ['g1f3 d7d5 c2c4 d5c4 e2e3 g8f6 f1c4 e7e6 e1g1 c7c5', 5, 'Reti: Queens Gambit Reversed']
    ];

    var bookIndex = null;

    function posKey(state) {
        return state.hashHi + '_' + state.hashLo;
    }

    function fastUciToMove(state, uci) {
        if (!uci || uci.length < 4) { return 0; }
        var from = Engine.algebraicToSquare(uci.slice(0, 2));
        var to = Engine.algebraicToSquare(uci.slice(2, 4));
        if (from < 0 || to < 0) { return 0; }
        var piece = state.board[from];
        if (!piece) { return 0; }
        var pType = piece & Engine.TYPE_MASK;
        var captured = state.board[to];
        var flags = Engine.FLAG_NORMAL;
        var promo = 0;

        if (uci.length >= 5) {
            var ch = uci.charAt(4).toLowerCase();
            if (ch === 'q') { promo = Engine.QUEEN; }
            else if (ch === 'r') { promo = Engine.ROOK; }
            else if (ch === 'b') { promo = Engine.BISHOP; }
            else if (ch === 'n') { promo = Engine.KNIGHT; }
        }

        if (pType === Engine.PAWN) {
            if (to === state.epSquare && !captured) {
                flags = Engine.FLAG_EP;
                captured = ((state.turn === Engine.WHITE) ? Engine.BLACK : Engine.WHITE) | Engine.PAWN;
            } else if (Math.abs((to >>> 4) - (from >>> 4)) === 2) {
                flags = Engine.FLAG_PAWN_TWO;
            }
        } else if (pType === Engine.KING) {
            var df = (to & 7) - (from & 7);
            if (df === 2) { flags = Engine.FLAG_CASTLE_K; }
            else if (df === -2) { flags = Engine.FLAG_CASTLE_Q; }
        }

        return Engine.packMove(from, to, promo, captured, flags);
    }

    function buildIndex() {
        if (bookIndex) {
            return bookIndex;
        }
        bookIndex = {};
        var i, j, line, uciList, weight, name, state, move, key, entries, k, found;
        for (i = 0; i < LINES.length; i++) {
            line = LINES[i];
            uciList = line[0].split(' ');
            weight = line[1];
            name = line[2];
            state = Engine.createState();

            for (j = 0; j < uciList.length; j++) {
                move = fastUciToMove(state, uciList[j]);
                if (!move) {
                    break;
                }
                key = posKey(state);
                entries = bookIndex[key];
                if (!entries) {
                    entries = [];
                    bookIndex[key] = entries;
                }
                found = false;
                for (k = 0; k < entries.length; k++) {
                    if (entries[k].move === move) {
                        entries[k].weight += weight;
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    entries.push({
                        move: move,
                        uci: uciList[j],
                        weight: weight,
                        name: name
                    });
                }
                Engine.makeMove(state, move);
            }
        }
        return bookIndex;
    }

    function warmup() {
        buildIndex();
    }

    function probe(state, maxPly, biasTop) {
        if (typeof maxPly === 'number' && state.history.length >= maxPly) {
            return null;
        }
        var idx = buildIndex();
        var entries = idx[posKey(state)];
        if (!entries || entries.length === 0) {
            return null;
        }

        // Verify at least one legal matching move using single-square move gen
        var valid = [];
        var totalWeight = 0;
        var i, j, e, w, fromMoves;
        for (i = 0; i < entries.length; i++) {
            e = entries[i];
            fromMoves = Engine.generateLegalMovesFrom(state, e.move & 127);
            for (j = 0; j < fromMoves.length; j++) {
                if (fromMoves[j] === e.move) {
                    w = biasTop ? (e.weight * e.weight) : e.weight;
                    valid.push({ move: e.move, uci: e.uci, weight: w, name: e.name });
                    totalWeight += w;
                    break;
                }
            }
        }
        if (valid.length === 0 || totalWeight <= 0) {
            return null;
        }

        var r = Math.random() * totalWeight;
        var acc = 0;
        for (i = 0; i < valid.length; i++) {
            acc += valid[i].weight;
            if (r <= acc) {
                return valid[i];
            }
        }
        return valid[valid.length - 1];
    }

    function getLineCount() {
        return LINES.length;
    }

    function getLines() {
        return LINES;
    }

    var ChessOpenings = {
        warmup: warmup,
        probe: probe,
        getLineCount: getLineCount,
        getLines: getLines
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ChessOpenings;
    }
    root.ChessOpenings = ChessOpenings;
}(this));
