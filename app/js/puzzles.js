(function (root) {
    'use strict';

    var Engine = (typeof module !== 'undefined' && module.exports)
        ? require('./engine')
        : root.ChessEngine;

    var Data = (typeof module !== 'undefined' && module.exports)
        ? require('./puzzles-data')
        : root.ChessPuzzlesData;

    var HEX = '0123456789abcdef';

    function getBooks() {
        var books = (Data && Data.books) ? Data.books : [];
        var out = [];
        var i, b;
        for (i = 0; i < books.length; i++) {
            b = books[i];
            out.push({
                id: b.id,
                title: b.title,
                desc: b.desc,
                count: b.items.length
            });
        }
        return out;
    }

    function getBook(bookId) {
        var books = (Data && Data.books) ? Data.books : [];
        var i;
        for (i = 0; i < books.length; i++) {
            if (books[i].id === bookId) {
                return books[i];
            }
        }
        return books.length > 0 ? books[0] : null;
    }

    function isBitSet(hexStr, idx) {
        if (!hexStr || idx < 0) {
            return false;
        }
        var charIdx = idx >>> 2;
        if (charIdx >= hexStr.length) {
            return false;
        }
        var val = parseInt(hexStr.charAt(charIdx), 16);
        if (isNaN(val)) {
            return false;
        }
        return ((val >>> (idx & 3)) & 1) === 1;
    }

    function setBit(hexStr, idx) {
        if (idx < 0) {
            return hexStr || '';
        }
        var s = hexStr || '';
        var charIdx = idx >>> 2;
        while (s.length <= charIdx) {
            s += '0';
        }
        var val = parseInt(s.charAt(charIdx), 16);
        if (isNaN(val)) { val = 0; }
        val |= (1 << (idx & 3));
        return s.slice(0, charIdx) + HEX.charAt(val) + s.slice(charIdx + 1);
    }

    function countBits(hexStr, maxLen) {
        if (!hexStr) {
            return 0;
        }
        var limit = (typeof maxLen === 'number') ? maxLen : (hexStr.length * 4);
        var count = 0;
        var i;
        for (i = 0; i < limit; i++) {
            if (isBitSet(hexStr, i)) {
                count++;
            }
        }
        return count;
    }

    function loadPuzzle(bookId, index) {
        var book = getBook(bookId);
        if (!book || book.items.length === 0) {
            return null;
        }
        var safeIdx = (index >= 0 && index < book.items.length) ? index : 0;
        var entry = book.items[safeIdx];
        var fen = entry[0];
        var uciList = entry[1].split(' ');
        var rating = entry[2];

        var state = Engine.loadFEN(fen);
        if (!state || uciList.length < 2) {
            return null;
        }
        var setupMove = Engine.uciToMove(state, uciList[0]);
        if (!setupMove) {
            return null;
        }
        Engine.makeMove(state, setupMove);

        return {
            bookId: book.id,
            bookTitle: book.title,
            index: safeIdx,
            total: book.items.length,
            rating: rating,
            fen: fen,
            uciList: uciList,
            step: 1,
            state: state,
            solverColor: state.turn,
            setupMove: setupMove,
            lastMove: setupMove,
            hadError: false,
            hintStage: 0,
            solved: false,
            showingSolution: false
        };
    }

    function tryMove(session, move) {
        if (!session || session.solved || session.step >= session.uciList.length) {
            return { status: 'ignored' };
        }
        var expectedUci = session.uciList[session.step];
        var moveUci = Engine.moveToUCI(move);
        var isExact = (moveUci === expectedUci);

        // Check if move delivers immediate checkmate (handles alternate mate-in-1 lines)
        var isAltMate = false;
        if (!isExact) {
            var testState = Engine.cloneState(session.state);
            if (Engine.makeMove(testState, move)) {
                var st = Engine.getGameStatus(testState);
                if (st.over && st.reason === 'checkmate') {
                    isAltMate = true;
                }
            }
        }

        if (!isExact && !isAltMate) {
            session.hadError = true;
            return {
                status: 'wrong',
                move: move
            };
        }

        Engine.makeMove(session.state, move);
        session.lastMove = move;
        session.step++;
        session.hintStage = 0;

        if (isAltMate || session.step >= session.uciList.length) {
            session.solved = true;
            return {
                status: 'solved',
                move: move,
                isClean: !session.hadError
            };
        }

        var replyUci = session.uciList[session.step];
        var replyMove = Engine.uciToMove(session.state, replyUci);
        if (!replyMove) {
            session.solved = true;
            return {
                status: 'solved',
                move: move,
                isClean: !session.hadError
            };
        }

        return {
            status: 'correct_reply',
            move: move,
            replyMove: replyMove
        };
    }

    function applyReply(session, replyMove) {
        if (!session || !replyMove || session.solved) {
            return false;
        }
        Engine.makeMove(session.state, replyMove);
        session.lastMove = replyMove;
        session.step++;
        return true;
    }

    function getHint(session) {
        if (!session || session.solved || session.step >= session.uciList.length) {
            return null;
        }
        var targetUci = session.uciList[session.step];
        var targetMove = Engine.uciToMove(session.state, targetUci);
        if (!targetMove) {
            return null;
        }
        session.hadError = true;
        if (session.hintStage < 2) {
            session.hintStage++;
        }
        return {
            stage: session.hintStage,
            from: targetMove & 127,
            to: (session.hintStage >= 2) ? ((targetMove >>> 7) & 127) : -1
        };
    }

    function getRemainingMoves(session) {
        if (!session || session.step >= session.uciList.length) {
            return [];
        }
        return session.uciList.slice(session.step);
    }

    function findNextUnsolved(bookId, fromIndex, solvedHex) {
        var book = getBook(bookId);
        if (!book || book.items.length === 0) {
            return 0;
        }
        var n = book.items.length;
        var offset, idx;
        for (offset = 1; offset <= n; offset++) {
            idx = (fromIndex + offset) % n;
            if (!isBitSet(solvedHex, idx)) {
                return idx;
            }
        }
        return (fromIndex + 1) % n;
    }

    var ChessPuzzles = {
        getBooks: getBooks,
        getBook: getBook,
        isBitSet: isBitSet,
        setBit: setBit,
        countBits: countBits,
        loadPuzzle: loadPuzzle,
        tryMove: tryMove,
        applyReply: applyReply,
        getHint: getHint,
        getRemainingMoves: getRemainingMoves,
        findNextUnsolved: findNextUnsolved
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ChessPuzzles;
    }
    root.ChessPuzzles = ChessPuzzles;
}(this));
