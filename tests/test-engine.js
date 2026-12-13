'use strict';

var assert = require('assert');
var Engine = require('../app/js/engine');
var Openings = require('../app/js/openings');

var passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log('  PASS: ' + name);
}

console.log('Running engine & openings tests...');

// 1. Perft Suite (standard Chess Programming Wiki positions)
test('Perft Startpos D1..D4', function () {
    var s = Engine.createState(Engine.START_FEN);
    assert.strictEqual(Engine.perft(s, 1), 20);
    assert.strictEqual(Engine.perft(s, 2), 400);
    assert.strictEqual(Engine.perft(s, 3), 8902);
    assert.strictEqual(Engine.perft(s, 4), 197281);
    assert.strictEqual(Engine.toFEN(s), Engine.START_FEN);
});

test('Perft Position 2 (Kiwipete) D1..D3', function () {
    var fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    var s = Engine.createState(fen);
    assert.strictEqual(Engine.perft(s, 1), 48);
    assert.strictEqual(Engine.perft(s, 2), 2039);
    assert.strictEqual(Engine.perft(s, 3), 97862);
    assert.strictEqual(Engine.toFEN(s), fen);
});

test('Perft Position 3 (En Passant & Promotions) D1..D4', function () {
    var fen = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1';
    var s = Engine.createState(fen);
    assert.strictEqual(Engine.perft(s, 1), 14);
    assert.strictEqual(Engine.perft(s, 2), 191);
    assert.strictEqual(Engine.perft(s, 3), 2812);
    assert.strictEqual(Engine.perft(s, 4), 43238);
});

test('Perft Position 4 (Castling & Promotions) D1..D3', function () {
    var fen = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1';
    var s = Engine.createState(fen);
    assert.strictEqual(Engine.perft(s, 1), 6);
    assert.strictEqual(Engine.perft(s, 2), 264);
    assert.strictEqual(Engine.perft(s, 3), 9467);
});

test('Perft Position 5 D1..D3', function () {
    var fen = 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8';
    var s = Engine.createState(fen);
    assert.strictEqual(Engine.perft(s, 1), 44);
    assert.strictEqual(Engine.perft(s, 2), 1486);
    assert.strictEqual(Engine.perft(s, 3), 62379);
});

test('Perft Position 6 D1..D3', function () {
    var fen = 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10';
    var s = Engine.createState(fen);
    assert.strictEqual(Engine.perft(s, 1), 46);
    assert.strictEqual(Engine.perft(s, 2), 2079);
    assert.strictEqual(Engine.perft(s, 3), 89890);
});

// 2. Rules & Edge Cases
test('En passant horizontal pin check is illegal', function () {
    var s = Engine.createState('8/8/8/8/k2pP2R/8/8/4K3 b - e3 0 1');
    var moves = Engine.generateLegalMoves(s, false);
    var i, ucis = [];
    for (i = 0; i < moves.length; i++) {
        ucis.push(Engine.moveToUCI(moves[i]));
    }
    assert.strictEqual(ucis.indexOf('d4e3'), -1);
});

test('Castling rights lost when home rook is captured', function () {
    var s = Engine.createState('r3k2r/8/8/8/8/8/1B6/4K3 w kq - 0 1');
    var m = Engine.uciToMove(s, 'b2h8');
    assert.ok(m !== 0);
    Engine.makeMove(s, m);
    assert.strictEqual(s.castling & Engine.CASTLE_BK, 0);
    assert.ok((s.castling & Engine.CASTLE_BQ) !== 0);
});

test('Threefold repetition detection', function () {
    var s = Engine.createState();
    var seq = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
    var i, m;
    for (i = 0; i < seq.length; i++) {
        m = Engine.uciToMove(s, seq[i]);
        Engine.makeMove(s, m);
    }
    var status = Engine.getGameStatus(s);
    assert.strictEqual(status.over, true);
    assert.strictEqual(status.reason, 'threefold');
    assert.strictEqual(status.result, '1/2-1/2');
});

test('Fifty-move rule draw detection', function () {
    var s = Engine.createState('4k3/8/8/8/8/8/8/4K2R w - - 99 60');
    var m = Engine.uciToMove(s, 'h1h2');
    Engine.makeMove(s, m);
    var status = Engine.getGameStatus(s);
    assert.strictEqual(status.over, true);
    assert.strictEqual(status.reason, 'fifty_move');
});

test('Insufficient material detection matrix', function () {
    assert.strictEqual(Engine.isInsufficientMaterial(Engine.createState('4k3/8/8/8/8/8/8/4K3 w - - 0 1')), true);
    assert.strictEqual(Engine.isInsufficientMaterial(Engine.createState('4k3/8/8/8/8/8/8/3BK3 w - - 0 1')), true);
    assert.strictEqual(Engine.isInsufficientMaterial(Engine.createState('4k3/8/8/8/8/8/8/3NK3 w - - 0 1')), true);
    // Same-color bishops (c1 dark, f8 dark) -> insufficient
    assert.strictEqual(Engine.isInsufficientMaterial(Engine.createState('5b1k/8/8/8/8/8/8/2B1K3 w - - 0 1')), true);
    // Opposite-color bishops (c1 dark, c8 light) -> sufficient
    assert.strictEqual(Engine.isInsufficientMaterial(Engine.createState('2b4k/8/8/8/8/8/8/2B1K3 w - - 0 1')), false);
    // Lone pawn -> sufficient
    assert.strictEqual(Engine.isInsufficientMaterial(Engine.createState('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')), false);
});

test('SAN disambiguation, castling, promotion, checkmate', function () {
    // Rank & file disambiguation: Rooks on a1, e1, e5 (Black king on h8)
    var s = Engine.createState('7k/8/8/4R3/8/8/8/R3R1K1 w - - 0 1');
    assert.strictEqual(Engine.moveToSAN(s, Engine.uciToMove(s, 'a1c1')), 'Rac1');
    assert.strictEqual(Engine.moveToSAN(s, Engine.uciToMove(s, 'e5e3')), 'R5e3');

    // Three queens disambiguation (both file and rank needed: Qa4, Qe4, Qa1 -> d4)
    var sq3 = Engine.createState('6k1/8/8/8/Q3Q3/8/8/Q5K1 w - - 0 1');
    assert.strictEqual(Engine.moveToSAN(sq3, Engine.uciToMove(sq3, 'a4d4')), 'Qa4d4');

    // Promotion with checkmate
    var sp = Engine.createState('6k1/4P3/6K1/8/8/8/8/8 w - - 0 1');
    assert.strictEqual(Engine.moveToSAN(sp, Engine.uciToMove(sp, 'e7e8q')), 'e8=Q#');
});

test('FEN roundtrip and PGN export', function () {
    var fens = [
        Engine.START_FEN,
        'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
        '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'
    ];
    var i, s;
    for (i = 0; i < fens.length; i++) {
        s = Engine.createState(fens[i]);
        assert.strictEqual(Engine.toFEN(s), fens[i]);
    }
    var pgn = Engine.exportPGN(Engine.START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], {
        white: 'You',
        black: 'AI',
        result: '*'
    });
    assert.ok(pgn.indexOf('1. e4 e5 2. Nf3 Nc6 *') !== -1);
});

test('Opening book lines are 100% legal and probe returns valid moves', function () {
    var lines = Openings.getLines();
    assert.ok(lines.length >= 50);
    var i, j, parts, s, m;
    for (i = 0; i < lines.length; i++) {
        parts = lines[i][0].split(' ');
        s = Engine.createState();
        for (j = 0; j < parts.length; j++) {
            m = Engine.uciToMove(s, parts[j]);
            assert.ok(m !== 0, 'Illegal book move ' + parts[j] + ' in ' + lines[i][2]);
            Engine.makeMove(s, m);
        }
    }

    var start = Engine.createState();
    var pick = Openings.probe(start, 10, true);
    assert.ok(pick && pick.move !== 0);
    assert.strictEqual(Openings.probe(start, 0, true), null);
});

test('generateLegalMovesFrom and hasAnyLegalMove match full move gen', function () {
    var fens = [
        Engine.START_FEN,
        'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
    ];
    var f, s, allLegal, r, c, sq, fromMoves, totalFrom;
    for (f = 0; f < fens.length; f++) {
        s = Engine.createState(fens[f]);
        allLegal = Engine.generateLegalMoves(s, false);
        assert.strictEqual(Engine.hasAnyLegalMove(s), true);
        totalFrom = 0;
        for (r = 0; r < 8; r++) {
            for (c = 0; c < 8; c++) {
                sq = (r << 4) | c;
                fromMoves = Engine.generateLegalMovesFrom(s, sq);
                totalFrom += fromMoves.length;
            }
        }
        assert.strictEqual(totalFrom, allLegal.length);
    }

    var mate = Engine.createState('6k1/6Q1/6K1/8/8/8/8/8 b - - 0 1');
    assert.strictEqual(Engine.hasAnyLegalMove(mate), false);
    assert.strictEqual(Engine.getGameStatus(mate).reason, 'checkmate');

    var stale = Engine.createState('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    assert.strictEqual(Engine.hasAnyLegalMove(stale), false);
    assert.strictEqual(Engine.getGameStatus(stale).reason, 'stalemate');
});

console.log('All ' + passed + ' engine & openings tests passed!');
