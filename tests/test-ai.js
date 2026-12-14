'use strict';

var assert = require('assert');
var Engine = require('../app/js/engine');
var AI = require('../app/js/ai');

var tests = [];
function addTest(name, fn) {
    tests.push({ name: name, fn: fn });
}

addTest('Finds Mate in 1', function (done) {
    // White Queen + King vs Black King: Qa7# or Qc7# or Qd8#? Let's use unambiguous back-rank Rd8#
    var s = Engine.createState('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    AI.searchAsync(s, { level: 3, useBook: false }, function (res) {
        assert.strictEqual(res.uci, 'd1d8');
        done();
    });
});

addTest('Finds Mate in 2', function (done) {
    // Classic Mate in 2: 1. Qxh7+ Kxh7 2. Rh3# (White: Qa4, Rh1, Bg5? Wait: simpler: 1. Qg6+ Kh8 2. Qh7#)
    // Wait: White Qh5, Bc4, Kg1; Black Kg8, Rf8, pawns f7, g7, h7 -> wait f7 is pinned by Bc4? 1. Qxh7# is mate in 1!
    // Unambiguous Mate in 2: r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1 (Legal's mate: 1. Nf6+ gxf6 2. Bxf7#)
    // Wait let's use a super clean forced Mate in 2:
    // White: Kg1, Qf3, Rd1; Black: Kg8, Rb8, pawns f7, g7, h7 -> 1. Qxf7+ Kh8 2. Qf8+ Rxf8 3. Rxf8# (that's mate in 3).
    // Clean Mate in 2: White Kf6, Qd6; Black Kh8 -> 1. Qg3 or 1. Qf8+ Kh7 2. Qg7#
    // Or: White Kg1, Qc6, Rb1; Black Kh8, Rg8, pawns g7, h7 -> 1. Rb8 Rxb8 (1...g6 2. Qf6+ Rg7 3. Qxg7#) -> wait:
    // White: Kg1, Qe6, Rd1; Black: Kh8, Rf8, pawns g7, h7 -> 1. Qe7 Rg8 (or Kg8 2. Qxf8#) -> wait:
    // White: Kf2, Qh4, Ng5; Black: Kh8, pawns g7, h7 -> 1. Qxh7# is mate in 1. Remove pawn on g7, put Bg6? No:
    // Simple Morphy Mate in 2: 4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1 -> 1. Qb8+ Nxb8 2. Rd8#
    var s = Engine.createState('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1');
    AI.searchAsync(s, { level: 4, useBook: false }, function (res) {
        assert.strictEqual(res.uci, 'b3b8');
        done();
    });
});

addTest('Finds tactical queen capture (avoids blunder)', function (done) {
    // Hanging Black queen on d5 can be captured by White knight on c3 or bishop on c4
    var s = Engine.createState('r1b1kbnr/ppp2ppp/2n5/3qp3/2B5/2N5/PPPP1PPP/R1BQK1NR w KQkq - 0 5');
    AI.searchAsync(s, { level: 2, useBook: false }, function (res) {
        assert.ok(res.uci === 'c3d5' || res.uci === 'c4d5', 'Expected capture of d5 queen, got ' + res.uci);
        done();
    });
});

addTest('Strong level (2000ms) yields in small slices and obeys deadline', function (done) {
    // Complex middlegame (Kiwipete)
    var s = Engine.createState('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    var maxGap = 0;
    var lastTick = Date.now();
    var heartbeat = setInterval(function () {
        var now = Date.now();
        var gap = now - lastTick;
        if (gap > maxGap) { maxGap = gap; }
        lastTick = now;
    }, 10);

    AI.searchAsync(s, { level: 4, useBook: false }, function (res) {
        clearInterval(heartbeat);
        assert.ok(res.move !== 0);
        assert.ok(res.depth >= 3, 'Expected depth >= 3, got ' + res.depth);
        assert.ok(res.elapsedMs <= 2350, 'Elapsed too long: ' + res.elapsedMs);
        assert.ok(maxGap < 250, 'UI thread blocked too long: ' + maxGap + 'ms');
        console.log('    (Strong stats: depth=' + res.depth + ', nodes=' + res.nodes + ', elapsed=' + res.elapsedMs + 'ms, maxLoopGap=' + maxGap + 'ms)');
        done();
    });
});

addTest('Cancellation prevents callback from firing', function (done) {
    var s = Engine.createState('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    var fired = false;
    var job = AI.searchAsync(s, { level: 4, useBook: false }, function () {
        fired = true;
    });
    setTimeout(function () {
        job.cancel();
    }, 45);
    setTimeout(function () {
        assert.strictEqual(fired, false);
        done();
    }, 250);
});

addTest('Opening book probe and hintAsync work cleanly', function (done) {
    var s = Engine.createState();
    AI.hintAsync(s, function (res) {
        assert.ok(res.move !== 0);
        assert.strictEqual(res.source, 'book');
        done();
    });
});

addTest('shouldAcceptDraw respects move count and evaluation', function (done) {
    var early = Engine.createState();
    assert.strictEqual(AI.shouldAcceptDraw(early, Engine.WHITE), false);

    // Build > 24 plies of equal-ish moves
    var late = Engine.createState('4k3/8/8/8/8/8/8/4K3 w - - 0 20');
    var i;
    for (i = 0; i < 24; i++) {
        late.history.push({ move: 0, castling: 0, epSquare: -1, halfmoveClock: 0, hashHi: 0, hashLo: 0 });
    }
    assert.strictEqual(AI.shouldAcceptDraw(late, Engine.WHITE), true);

    var winning = Engine.createState('4k3/8/8/8/8/8/8/3QK3 w - - 0 20');
    for (i = 0; i < 24; i++) {
        winning.history.push({ move: 0, castling: 0, epSquare: -1, halfmoveClock: 0, hashHi: 0, hashLo: 0 });
    }
    assert.strictEqual(AI.shouldAcceptDraw(winning, Engine.WHITE), false);
    done();
});

addTest('Reported turn-17 FEN finishes cleanly even under tight deadlines and slice aborts', function (done) {
    var fen = 'r2qkb1r/5pp1/p1n3bp/1pppP3/3P1BP1/P1P2N1P/3Q1P2/RN3RK1 b k - 0 17';
    var s = Engine.createState(fen);
    var t0 = Date.now();

    // 1. Force totalDeadline expiry before Depth 1 can finish (previously hung forever)
    AI.searchAsync(s, { level: 2, maxTimeMs: 1, useBook: false }, function (res1) {
        var dt1 = Date.now() - t0;
        assert.ok(res1.move !== 0, 'Expected seeded legal move on 1ms deadline');
        assert.ok(Engine.uciToMove(s, res1.uci) !== 0, 'Move must be legal');
        assert.ok(dt1 < 180, 'Took too long on 1ms deadline: ' + dt1 + 'ms');

        // 2. Force repeated single-root-move slice aborts
        AI.searchAsync(s, { level: 3, maxTimeMs: 300, sliceBudgetMs: 1, useBook: false }, function (res2) {
            assert.ok(res2.move !== 0);
            assert.ok(Engine.uciToMove(s, res2.uci) !== 0);

            // 3. Standard levels 1..4 all return legal moves on reported FEN
            var lvl = 1;
            function runLvl() {
                if (lvl > 4) {
                    done();
                    return;
                }
                AI.searchAsync(s, { level: lvl }, function (resL) {
                    assert.ok(resL.move !== 0, 'Level ' + lvl + ' returned 0 move');
                    assert.ok(Engine.uciToMove(s, resL.uci) !== 0, 'Level ' + lvl + ' illegal move');
                    lvl++;
                    runLvl();
                });
            }
            runLvl();
        });
    });
});

addTest('Beginner (Easy) skips opening book, stays at depth <= 1, and varies moves', function (done) {
    var start = Engine.createState();
    AI.searchAsync(start, { level: 1 }, function (resStart) {
        assert.strictEqual(resStart.source, 'search');
        assert.ok(resStart.depth <= 1);
        assert.ok(Engine.uciToMove(start, resStart.uci) !== 0);

        var mid = Engine.createState('r2qkb1r/5pp1/p1n3bp/1pppP3/3P1BP1/P1P2N1P/3Q1P2/RN3RK1 b k - 0 17');
        var seen = {};
        var runs = 0;
        function sample() {
            if (runs >= 10) {
                var distinct = Object.keys(seen).length;
                assert.ok(distinct >= 2, 'Expected varied beginner moves, got ' + distinct);
                done();
                return;
            }
            AI.searchAsync(mid, { level: 1 }, function (r) {
                assert.ok(r.depth <= 1);
                assert.ok(Engine.uciToMove(mid, r.uci) !== 0);
                seen[r.uci] = true;
                runs++;
                sample();
            });
        }
        sample();
    });
});

console.log('Running AI tests...');
var idx = 0;
function next() {
    if (idx >= tests.length) {
        console.log('All ' + tests.length + ' AI tests passed!');
        return;
    }
    var t = tests[idx++];
    t.fn(function () {
        console.log('  PASS: ' + t.name);
        next();
    });
}
next();
