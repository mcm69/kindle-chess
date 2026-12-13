'use strict';

var assert = require('assert');
var Engine = require('../app/js/engine');
var Data = require('../app/js/puzzles-data');
var Puzzles = require('../app/js/puzzles');

var passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log('  PASS: ' + name);
}

console.log('Running puzzles dataset & manager tests...');

test('Dataset has 7 books and ~1750 valid sorted puzzles', function () {
    assert.ok(Data && Array.isArray(Data.books));
    assert.strictEqual(Data.books.length, 7);

    var total = 0;
    var i, j, book, prevRating, item, state, m, k, uciList, isMateBook;
    for (i = 0; i < Data.books.length; i++) {
        book = Data.books[i];
        assert.ok(book.id && book.title && book.desc);
        assert.ok(book.items.length >= 150, 'Book ' + book.id + ' too small: ' + book.items.length);
        total += book.items.length;
        prevRating = 0;
        isMateBook = (book.id === 'mate1' || book.id === 'mate2' || book.id === 'mate3' || book.id === 'backrank');

        for (j = 0; j < book.items.length; j++) {
            item = book.items[j];
            assert.strictEqual(item.length, 3);
            assert.ok(item[2] >= prevRating, 'Ratings not ascending in ' + book.id);
            prevRating = item[2];

            state = Engine.loadFEN(item[0]);
            assert.ok(state !== null, 'Invalid FEN in ' + book.id + '#' + j);
            uciList = item[1].split(' ');
            assert.ok(uciList.length >= 2 && (uciList.length % 2) === 0);

            for (k = 0; k < uciList.length; k++) {
                m = Engine.uciToMove(state, uciList[k]);
                assert.ok(m !== 0, 'Illegal move ' + uciList[k] + ' in ' + book.id + '#' + j);
                Engine.makeMove(state, m);
            }
            if (isMateBook) {
                var st = Engine.getGameStatus(state);
                assert.strictEqual(st.reason, 'checkmate', 'Expected checkmate in ' + book.id + '#' + j);
            }
        }
    }
    assert.strictEqual(total, 1750);
    console.log('    (Verified all ' + total + ' puzzles across 7 books)');
});

test('Bitset helpers encode, toggle, and count cleanly', function () {
    var hex = '';
    assert.strictEqual(Puzzles.isBitSet(hex, 0), false);
    hex = Puzzles.setBit(hex, 0);
    hex = Puzzles.setBit(hex, 5);
    hex = Puzzles.setBit(hex, 249);
    assert.strictEqual(Puzzles.isBitSet(hex, 0), true);
    assert.strictEqual(Puzzles.isBitSet(hex, 1), false);
    assert.strictEqual(Puzzles.isBitSet(hex, 5), true);
    assert.strictEqual(Puzzles.isBitSet(hex, 249), true);
    assert.strictEqual(Puzzles.countBits(hex, 250), 3);
    assert.strictEqual(Puzzles.findNextUnsolved('mate1', 0, hex), 1);
});

test('Puzzle session setup, multi-ply solve, wrong move, and 2-stage hint', function () {
    var session = Puzzles.loadPuzzle('mate2', 0);
    assert.ok(session !== null);
    assert.strictEqual(session.step, 1);
    assert.ok(session.setupMove !== 0);

    // 2-stage hint
    var h1 = Puzzles.getHint(session);
    assert.strictEqual(h1.stage, 1);
    assert.ok(h1.from >= 0 && h1.to === -1);
    var h2 = Puzzles.getHint(session);
    assert.strictEqual(h2.stage, 2);
    assert.ok(h2.from >= 0 && h2.to >= 0);

    // Wrong move does not advance step
    var legal = Engine.generateLegalMoves(session.state, false);
    var expectedUci = session.uciList[session.step];
    var wrongMove = 0;
    var i;
    for (i = 0; i < legal.length; i++) {
        if (Engine.moveToUCI(legal[i]) !== expectedUci) {
            wrongMove = legal[i];
            break;
        }
    }
    if (wrongMove) {
        var wr = Puzzles.tryMove(session, wrongMove);
        assert.strictEqual(wr.status, 'wrong');
        assert.strictEqual(session.step, 1);
    }

    // Play full solution on a fresh session
    var cleanSession = Puzzles.loadPuzzle('mate2', 0);
    var m1 = Engine.uciToMove(cleanSession.state, cleanSession.uciList[1]);
    var r1 = Puzzles.tryMove(cleanSession, m1);
    assert.strictEqual(r1.status, 'correct_reply');
    assert.ok(r1.replyMove !== 0);
    Puzzles.applyReply(cleanSession, r1.replyMove);

    var m2 = Engine.uciToMove(cleanSession.state, cleanSession.uciList[3]);
    var r2 = Puzzles.tryMove(cleanSession, m2);
    assert.strictEqual(r2.status, 'solved');
    assert.strictEqual(r2.isClean, true);
    assert.strictEqual(cleanSession.solved, true);
});

console.log('All ' + passed + ' puzzle tests passed!');
