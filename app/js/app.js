(function (root) {
    'use strict';

    var Engine = root.ChessEngine;
    var AI = root.ChessAI;
    var Puzzles = root.ChessPuzzles;
    var Pieces = root.ChessPieces;
    var Renderer = root.ChessRenderer;
    var Input = root.ChessInput;
    var Storage = root.ChessStorage;
    var Kindle = root.KindleBridge;

    var WHITE = Engine.WHITE;
    var BLACK = Engine.BLACK;

    var settings = Storage.loadSettings();
    var stats = Storage.loadStats();
    var puzzleProgress = Storage.loadPuzzles();

    // App state
    var mode = 'ai'; // 'ai' | 'pass' | 'puzzle'
    var flipped = false;
    var aiColor = BLACK;
    var aiLevel = settings.aiLevel || 2;
    var initialFen = Engine.START_FEN;
    var state = Engine.createState(initialFen);
    var uciMoves = [];
    var sanMoves = [];
    var gameResult = null; // null or { result, reason, winner }

    var selectedSq = -1;
    var legalTargets = {};
    var hintFrom = -1;
    var hintTo = -1;
    var reviewPly = -1; // -1 means live board

    var aiJob = null;
    var hintJob = null;
    var aiThinking = false;
    var puzzleSession = null;
    var puzzleTimer = null;
    var pendingPromo = null;
    var toastTimer = null;
    var resizeTimer = null;

    var hudCache = {};
    var lastMatKey = '';
    var lastMatData = null;
    var perfLog = [];
    var perfTimer = null;

    function recordPerf(entry) {
        perfLog.push(entry);
        if (perfLog.length > 20) {
            perfLog.shift();
        }
        try {
            if (root.console && typeof root.console.log === 'function') {
                root.console.log('[CHESS_PERF] ' + JSON.stringify(entry));
            }
        } catch (e) {
            // Ignore
        }
        if (perfTimer) { clearTimeout(perfTimer); }
        perfTimer = setTimeout(function () {
            perfTimer = null;
            try {
                if (root.localStorage) {
                    root.localStorage.setItem('kindle_chess_v1_perf', JSON.stringify(perfLog.slice(-10)));
                }
            } catch (e2) {
                // Ignore
            }
        }, 120);
    }

    // Modal state
    var newModalDraft = {
        mode: 'ai',
        aiColor: settings.aiColor || 'white',
        aiLevel: settings.aiLevel || 2
    };
    var puzzleBrowseBookId = puzzleProgress.activeBookId || 'mate1';
    var puzzleBrowsePage = 0;
    var PUZZLES_PER_PAGE = 25;

    // DOM refs
    function $(id) { return document.getElementById(id); }

    var dom = {
        hudBadge: $('hud-badge'),
        hudMetric: $('hud-metric'),
        btnNew: $('btn-new'),
        btnSettings: $('btn-settings'),
        btnExit: $('btn-exit'),

        playfield: $('playfield'),
        boardArea: $('board-area'),
        boardWrap: $('board-wrap'),
        boardDom: $('board-dom'),
        dragGhost: $('drag-ghost'),
        toast: $('toast'),

        stripTop: $('strip-top'),
        topDot: $('top-dot'),
        topName: $('top-name'),
        topStatus: $('top-status'),
        topCaptured: $('top-captured'),
        topDiff: $('top-diff'),

        stripBottom: $('strip-bottom'),
        botDot: $('bot-dot'),
        botName: $('bot-name'),
        botStatus: $('bot-status'),
        botCaptured: $('bot-captured'),
        botDiff: $('bot-diff'),

        stripInfo: $('strip-info'),
        infoText: $('info-text'),
        btnInfoAction: $('btn-info-action'),

        act1: $('act-1'),
        act2: $('act-2'),
        act3: $('act-3'),
        act4: $('act-4'),
        act5: $('act-5'),

        refreshFlash: $('refresh-flash')
    };

    var renderer = null;
    var inputCtrl = null;

    function showToast(msg, ms) {
        if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
        }
        dom.toast.textContent = msg;
        dom.toast.className = 'toast';
        toastTimer = setTimeout(function () {
            toastTimer = null;
            dom.toast.className = 'toast hidden';
        }, ms || 1900);
    }

    function cancelAsyncWork() {
        if (aiJob) {
            aiJob.cancel();
            aiJob = null;
        }
        if (hintJob) {
            hintJob.cancel();
            hintJob = null;
        }
        if (puzzleTimer) {
            clearTimeout(puzzleTimer);
            puzzleTimer = null;
        }
        aiThinking = false;
    }

    function applyBodyThemeClasses() {
        var cls = [];
        if (settings.pureBw) { cls.push('bw-mode'); }
        document.body.className = cls.join(' ');
    }

    function shouldUseHatch() {
        return !!(settings.pureBw || settings.alwaysHatch);
    }

    function clearSelection() {
        selectedSq = -1;
        legalTargets = {};
    }

    function clearHints() {
        hintFrom = -1;
        hintTo = -1;
    }

    function isHumanTurn() {
        if (reviewPly !== -1) { return false; }
        if (mode === 'puzzle') {
            return !!(puzzleSession && !puzzleSession.solved && !puzzleSession.showingSolution && !puzzleTimer &&
                puzzleSession.state.turn === puzzleSession.solverColor);
        }
        if (gameResult) { return false; }
        if (mode === 'ai') {
            return !aiThinking && state.turn !== aiColor;
        }
        return true;
    }

    function getActiveState() {
        if (mode === 'puzzle' && puzzleSession) {
            return puzzleSession.state;
        }
        if (reviewPly >= 0) {
            var rev = Engine.createState(initialFen);
            var i, m;
            var limit = Math.min(reviewPly, uciMoves.length);
            for (i = 0; i < limit; i++) {
                m = Engine.uciToMove(rev, uciMoves[i]);
                if (!m) { break; }
                Engine.makeMove(rev, m);
            }
            return rev;
        }
        return state;
    }

    function getLastMoveSquares(activeState) {
        if (mode === 'puzzle' && puzzleSession && puzzleSession.lastMove) {
            var pm = puzzleSession.lastMove;
            return { from: pm & 127, to: (pm >>> 7) & 127 };
        }
        if (activeState.history.length > 0) {
            var lm = activeState.history[activeState.history.length - 1].move;
            return { from: lm & 127, to: (lm >>> 7) & 127 };
        }
        return { from: -1, to: -1 };
    }

    function setTextCached(key, el, val) {
        if (hudCache[key] !== val) {
            hudCache[key] = val;
            el.textContent = val;
        }
    }

    function setClassCached(key, el, val) {
        if (hudCache[key] !== val) {
            hudCache[key] = val;
            el.className = val;
        }
    }

    function setDisabledCached(key, el, val) {
        var b = !!val;
        if (hudCache[key] !== b) {
            hudCache[key] = b;
            el.disabled = b;
        }
    }

    function renderCapturedStripCached(key, containerEl, diffEl, piecesArr, diffVal) {
        var sig = piecesArr.join(',') + '|' + diffVal;
        if (hudCache[key] === sig) {
            return;
        }
        hudCache[key] = sig;
        while (containerEl.firstChild) {
            containerEl.removeChild(containerEl.firstChild);
        }
        var maxIcons = Math.min(piecesArr.length, 10);
        var i, span;
        for (i = 0; i < maxIcons; i++) {
            span = document.createElement('span');
            span.className = 'cap-icon';
            span.appendChild(Pieces.buildPieceSvg(piecesArr[i], 'piece-svg'));
            containerEl.appendChild(span);
        }
        diffEl.textContent = (diffVal > 0) ? ('+' + diffVal) : '';
    }

    function renderStripsAndHud(activeState, precomputedInCheck) {
        var topColor = flipped ? WHITE : BLACK;
        var botColor = flipped ? BLACK : WHITE;
        var inCheck = (typeof precomputedInCheck === 'boolean')
            ? precomputedInCheck
            : Engine.isInCheck(activeState, activeState.turn);

        var matKey = activeState.hashHi + '_' + activeState.hashLo;
        if (lastMatKey !== matKey || !lastMatData) {
            lastMatKey = matKey;
            lastMatData = Engine.getCapturedAndMaterial(activeState);
        }
        var mat = lastMatData;

        function labelFor(color) {
            var cName = (color === WHITE) ? 'White' : 'Black';
            if (mode === 'ai') {
                if (color === aiColor) {
                    var lvl = AI.LEVELS[aiLevel] || AI.LEVELS[2];
                    return cName + ' · AI (' + lvl.label + ')';
                }
                return cName + ' · You';
            }
            if (mode === 'puzzle' && puzzleSession) {
                return cName + (color === puzzleSession.solverColor ? ' · Find Best' : ' · Opponent');
            }
            return cName;
        }

        setTextCached('topName', dom.topName, labelFor(topColor));
        setTextCached('botName', dom.botName, labelFor(botColor));

        setClassCached('topDot', dom.topDot, 'turn-dot' + (activeState.turn === topColor ? ' active' : ''));
        setClassCached('botDot', dom.botDot, 'turn-dot' + (activeState.turn === botColor ? ' active' : ''));

        function setStatusPill(key, el, color) {
            if (mode === 'ai' && aiThinking && color === aiColor && reviewPly === -1) {
                setTextCached(key + '_t', el, 'Thinking...');
                setClassCached(key + '_c', el, 'status-pill');
            } else if (inCheck && activeState.turn === color) {
                setTextCached(key + '_t', el, 'CHECK');
                setClassCached(key + '_c', el, 'status-pill');
            } else {
                setTextCached(key + '_t', el, '');
                setClassCached(key + '_c', el, 'status-pill hidden');
            }
        }
        setStatusPill('topStatus', dom.topStatus, topColor);
        setStatusPill('botStatus', dom.botStatus, botColor);

        renderCapturedStripCached(
            'topCap',
            dom.topCaptured,
            dom.topDiff,
            topColor === WHITE ? mat.capturedByWhite : mat.capturedByBlack,
            topColor === WHITE ? mat.diffWhite : -mat.diffWhite
        );
        renderCapturedStripCached(
            'botCap',
            dom.botCaptured,
            dom.botDiff,
            botColor === WHITE ? mat.capturedByWhite : mat.capturedByBlack,
            botColor === WHITE ? mat.diffWhite : -mat.diffWhite
        );

        // HUD
        if (mode === 'puzzle' && puzzleSession) {
            setTextCached('hudBadge', dom.hudBadge, 'PUZZLE · ' + puzzleSession.bookTitle.toUpperCase());
            setTextCached('hudMetric', dom.hudMetric, '#' + (puzzleSession.index + 1) + '/' + puzzleSession.total + ' · ★' + puzzleSession.rating);
        } else if (mode === 'ai') {
            var lvlInfo = AI.LEVELS[aiLevel] || AI.LEVELS[2];
            setTextCached('hudBadge', dom.hudBadge, 'VS AI · ' + lvlInfo.label.toUpperCase());
            setTextCached('hudMetric', dom.hudMetric, 'Move ' + activeState.fullmoveNumber);
        } else {
            setTextCached('hudBadge', dom.hudBadge, 'PASS & PLAY');
            setTextCached('hudMetric', dom.hudMetric, 'Move ' + activeState.fullmoveNumber);
        }

        // Info strip
        if (reviewPly >= 0) {
            setTextCached('infoText', dom.infoText, 'Reviewing ply ' + reviewPly + ' / ' + uciMoves.length);
            setTextCached('infoBtnT', dom.btnInfoAction, 'Live');
            setClassCached('infoBtnC', dom.btnInfoAction, 'btn-mini');
        } else if (mode === 'puzzle' && puzzleSession) {
            if (puzzleSession.solved) {
                setTextCached('infoText', dom.infoText, puzzleSession.showingSolution ? 'Solution complete.' : 'Solved! Well played.');
                setTextCached('infoBtnT', dom.btnInfoAction, 'Next >');
                setClassCached('infoBtnC', dom.btnInfoAction, 'btn-mini');
            } else if (puzzleSession.showingSolution) {
                setTextCached('infoText', dom.infoText, 'Showing solution...');
                setClassCached('infoBtnC', dom.btnInfoAction, 'btn-mini hidden');
            } else {
                var sideStr = (puzzleSession.solverColor === WHITE) ? 'White' : 'Black';
                setTextCached('infoText', dom.infoText, sideStr + ' to move · Find the winning tactic');
                setClassCached('infoBtnC', dom.btnInfoAction, 'btn-mini hidden');
            }
        } else {
            if (gameResult) {
                setTextCached('infoText', dom.infoText, formatGameOverText(gameResult));
            } else if (sanMoves.length === 0) {
                setTextCached('infoText', dom.infoText, (activeState.turn === WHITE ? 'White' : 'Black') + ' to move · Tap Moves for PGN');
            } else {
                var startIdx = Math.max(0, sanMoves.length - 6);
                var parts = [];
                var k;
                for (k = startIdx; k < sanMoves.length; k++) {
                    if ((k & 1) === 0) {
                        parts.push(((k >>> 1) + 1) + '. ' + sanMoves[k]);
                    } else {
                        if (k === startIdx) {
                            parts.push(((k >>> 1) + 1) + '... ' + sanMoves[k]);
                        } else {
                            parts.push(sanMoves[k]);
                        }
                    }
                }
                setTextCached('infoText', dom.infoText, parts.join(' '));
            }
            setClassCached('infoBtnC', dom.btnInfoAction, 'btn-mini hidden');
        }

        // Bottom Action Bar
        if (mode === 'puzzle') {
            setTextCached('act1T', dom.act1, 'Books');
            setDisabledCached('act1D', dom.act1, false);
            setTextCached('act2T', dom.act2, 'Hint');
            setDisabledCached('act2D', dom.act2, !!(puzzleSession && (puzzleSession.solved || puzzleSession.showingSolution)));
            setTextCached('act3T', dom.act3, 'Retry');
            setDisabledCached('act3D', dom.act3, false);
            setTextCached('act4T', dom.act4, (puzzleSession && puzzleSession.solved) ? 'Next' : 'Solution');
            setDisabledCached('act4D', dom.act4, !!(puzzleSession && puzzleSession.showingSolution));
            setTextCached('act5T', dom.act5, 'Refresh');
        } else {
            setTextCached('act1T', dom.act1, 'Undo');
            setDisabledCached('act1D', dom.act1, (uciMoves.length === 0 && !aiThinking) || reviewPly !== -1);
            setTextCached('act2T', dom.act2, 'Hint');
            setDisabledCached('act2D', dom.act2, !!gameResult || aiThinking || reviewPly !== -1);
            setTextCached('act3T', dom.act3, 'Flip');
            setDisabledCached('act3D', dom.act3, false);
            setTextCached('act4T', dom.act4, 'Moves');
            setDisabledCached('act4D', dom.act4, false);
            setTextCached('act5T', dom.act5, 'Refresh');
        }
    }

    function renderAll() {
        var t0 = Date.now();
        var activeState = getActiveState();
        var last = getLastMoveSquares(activeState);
        var inCheck = Engine.isInCheck(activeState, activeState.turn);
        var checkSq = inCheck ? activeState.kings[activeState.turn] : -1;

        var tBoard0 = Date.now();
        var rStats = renderer.render({
            state: activeState,
            flipped: flipped,
            useHatch: shouldUseHatch(),
            showCoords: settings.showCoords,
            selectedSq: selectedSq,
            lastFrom: last.from,
            lastTo: last.to,
            hintFrom: hintFrom,
            hintTo: hintTo,
            checkSq: checkSq,
            legalTargets: settings.showDots ? legalTargets : {}
        });
        var tHud0 = Date.now();
        renderStripsAndHud(activeState, inCheck);
        var tEnd = Date.now();

        return {
            boardMs: tHud0 - tBoard0,
            hudMs: tEnd - tHud0,
            totalRenderMs: tEnd - t0,
            sqChanged: rStats ? rStats.changedSquares : 0
        };
    }

    function scheduleGameSave() {
        if (mode === 'puzzle') {
            Storage.scheduleSave(function () {
                Storage.savePuzzles(puzzleProgress);
            });
            return;
        }
        var snapshot = {
            mode: mode,
            flipped: flipped,
            aiColor: aiColor,
            aiLevel: aiLevel,
            initialFen: initialFen,
            uciMoves: uciMoves.slice(0),
            result: gameResult
        };
        Storage.scheduleSave(function () {
            Storage.saveGame(snapshot);
        });
    }

    function formatGameOverText(res) {
        if (!res) { return ''; }
        var map = {
            checkmate: (res.winner === WHITE ? 'White' : 'Black') + ' wins by checkmate',
            stalemate: 'Draw by stalemate',
            threefold: 'Draw by threefold repetition',
            fifty_move: 'Draw by 50-move rule',
            insufficient: 'Draw by insufficient material',
            resign: (res.winner === WHITE ? 'White' : 'Black') + ' wins by resignation',
            draw_agreed: 'Draw by agreement'
        };
        return (res.result || '') + ' · ' + (map[res.reason] || res.reason);
    }

    function recordAIStatsIfNeeded(res) {
        if (mode !== 'ai' || !res) { return; }
        var bucket = stats[aiLevel] || { wins: 0, draws: 0, losses: 0 };
        if (res.result === '1/2-1/2') {
            bucket.draws++;
        } else if (res.winner && res.winner !== aiColor) {
            bucket.wins++;
        } else {
            bucket.losses++;
        }
        stats[aiLevel] = bucket;
        Storage.saveStats(stats);
    }

    function openModal(id) {
        $(id).className = 'modal-backdrop';
    }

    function closeModal(id) {
        $(id).className = 'modal-backdrop hidden';
    }

    function openGameOverModal(res) {
        $('go-title').textContent = (res.result === '1/2-1/2') ? 'Draw' : ((res.winner === WHITE ? 'White' : 'Black') + ' Wins');
        $('go-result').textContent = res.result;
        $('go-reason').textContent = formatGameOverText(res);
        openModal('modal-gameover');
    }

    function commitGameMove(move) {
        var t0 = Date.now();
        var san = Engine.moveToSAN(state, move);
        Engine.makeMove(state, move);
        uciMoves.push(Engine.moveToUCI(move));
        sanMoves.push(san);
        clearSelection();
        clearHints();

        var st = Engine.getGameStatus(state);
        var tLogic = Date.now() - t0;
        if (st.over) {
            gameResult = { result: st.result, reason: st.reason, winner: st.winner };
            recordAIStatsIfNeeded(gameResult);
            var rEnd = renderAll();
            recordPerf({ type: 'move', logicMs: tLogic, boardMs: rEnd.boardMs, hudMs: rEnd.hudMs, totalMs: Date.now() - t0, sqChanged: rEnd.sqChanged });
            scheduleGameSave();
            openGameOverModal(gameResult);
            return;
        }

        var willThink = (mode === 'ai' && state.turn === aiColor);
        if (willThink) {
            aiThinking = true;
        }
        var rStats = renderAll();
        recordPerf({ type: 'move', logicMs: tLogic, boardMs: rStats.boardMs, hudMs: rStats.hudMs, totalMs: Date.now() - t0, sqChanged: rStats.sqChanged });
        scheduleGameSave();

        if (willThink) {
            triggerAIMove(true);
        }
    }

    function triggerAIMove(skipRender) {
        if (mode !== 'ai' || gameResult || state.turn !== aiColor) {
            return;
        }
        if (aiJob) { aiJob.cancel(); }
        aiThinking = true;
        if (!skipRender) {
            renderStripsAndHud(state);
        }

        aiJob = AI.searchAsync(state, { level: aiLevel }, function (res) {
            aiJob = null;
            aiThinking = false;
            if (res) {
                recordPerf({
                    type: 'ai',
                    source: res.source,
                    elapsedMs: res.elapsedMs,
                    depth: res.depth,
                    nodes: res.nodes,
                    maxSliceMs: res.maxSliceMs || 0
                });
            }
            if (res && res.move && !gameResult && mode === 'ai' && state.turn === aiColor) {
                commitGameMove(res.move);
            } else {
                renderAll();
            }
        });
    }

    function commitPuzzleMove(move) {
        if (!puzzleSession) { return; }
        var outcome = Puzzles.tryMove(puzzleSession, move);
        clearSelection();
        clearHints();

        if (outcome.status === 'wrong') {
            puzzleProgress.streak = 0;
            var bookId = puzzleSession.bookId;
            puzzleProgress.attempted[bookId] = Puzzles.setBit(puzzleProgress.attempted[bookId], puzzleSession.index);
            renderAll();
            scheduleGameSave();
            showToast('Not the best move — try again', 1500);
            return;
        }

        if (outcome.status === 'solved') {
            var bId = puzzleSession.bookId;
            puzzleProgress.solved[bId] = Puzzles.setBit(puzzleProgress.solved[bId], puzzleSession.index);
            if (outcome.isClean) {
                puzzleProgress.streak = (puzzleProgress.streak || 0) + 1;
                if (puzzleProgress.streak > (puzzleProgress.bestStreak || 0)) {
                    puzzleProgress.bestStreak = puzzleProgress.streak;
                }
            } else {
                puzzleProgress.streak = 0;
            }
            renderAll();
            scheduleGameSave();
            showToast(outcome.isClean ? 'Solved! Streak ' + puzzleProgress.streak : 'Solved!', 1800);
            return;
        }

        if (outcome.status === 'correct_reply') {
            renderAll();
            puzzleTimer = setTimeout(function () {
                puzzleTimer = null;
                if (puzzleSession && !puzzleSession.solved) {
                    Puzzles.applyReply(puzzleSession, outcome.replyMove);
                    renderAll();
                }
            }, 180);
        }
    }

    function executeMove(move) {
        if (mode === 'puzzle') {
            commitPuzzleMove(move);
        } else {
            commitGameMove(move);
        }
    }

    function findMatchingLegalMoves(fromSq, toSq) {
        var active = getActiveState();
        var legal = Engine.generateLegalMovesFrom(active, fromSq);
        var matches = [];
        var i, m;
        for (i = 0; i < legal.length; i++) {
            m = legal[i];
            if (((m >>> 7) & 127) === toSq) {
                matches.push(m);
            }
        }
        return matches;
    }

    function openPromotionModal(fromSq, toSq, promoMoves) {
        pendingPromo = { fromSq: fromSq, toSq: toSq, moves: promoMoves };
        var color = getActiveState().turn;
        var map = { 5: 'promo-q', 4: 'promo-r', 3: 'promo-b', 2: 'promo-n' };
        var k, iconEl;
        for (k in map) {
            if (map.hasOwnProperty(k)) {
                iconEl = $(map[k]);
                while (iconEl.firstChild) { iconEl.removeChild(iconEl.firstChild); }
                iconEl.appendChild(Pieces.buildPieceSvg(color | parseInt(k, 10), 'piece-svg'));
            }
        }
        openModal('modal-promo');
    }

    function tryMoveSquares(fromSq, toSq) {
        if (!isHumanTurn()) { return false; }
        var matches = findMatchingLegalMoves(fromSq, toSq);
        if (matches.length === 0) {
            return false;
        }
        if (matches.length > 1) {
            openPromotionModal(fromSq, toSq, matches);
            return true;
        }
        executeMove(matches[0]);
        return true;
    }

    function selectSquare(sq) {
        var active = getActiveState();
        var p = active.board[sq];
        if (!p || (p & Engine.COLOR_MASK) !== active.turn) {
            clearSelection();
            return false;
        }
        selectedSq = sq;
        legalTargets = {};
        var legal = Engine.generateLegalMovesFrom(active, sq);
        var i, m, toSq;
        for (i = 0; i < legal.length; i++) {
            m = legal[i];
            toSq = (m >>> 7) & 127;
            if (((m >>> 17) & 31) !== 0) {
                legalTargets[toSq] = 'capture';
            } else if (!legalTargets[toSq]) {
                legalTargets[toSq] = 'quiet';
            }
        }
        return true;
    }

    function handleTapSquare(sq) {
        var t0 = Date.now();
        if (!isHumanTurn()) {
            if (reviewPly >= 0) {
                showToast('Tap Live to exit board review', 1400);
            }
            return;
        }

        if (selectedSq === sq) {
            clearSelection();
            var rDes = renderAll();
            recordPerf({ type: 'tap_clear', logicMs: 0, boardMs: rDes.boardMs, hudMs: rDes.hudMs, totalMs: Date.now() - t0, sqChanged: rDes.sqChanged });
            return;
        }

        if (selectedSq >= 0 && tryMoveSquares(selectedSq, sq)) {
            return;
        }

        var active = getActiveState();
        var p = active.board[sq];
        if (p && (p & Engine.COLOR_MASK) === active.turn) {
            var tSel0 = Date.now();
            selectSquare(sq);
            var tLogic = Date.now() - tSel0;
            var rSel = renderAll();
            recordPerf({ type: 'tap_select', logicMs: tLogic, boardMs: rSel.boardMs, hudMs: rSel.hudMs, totalMs: Date.now() - t0, sqChanged: rSel.sqChanged });
        } else if (selectedSq >= 0) {
            clearSelection();
            var rClr = renderAll();
            recordPerf({ type: 'tap_clear', logicMs: 0, boardMs: rClr.boardMs, hudMs: rClr.hudMs, totalMs: Date.now() - t0, sqChanged: rClr.sqChanged });
        }
    }

    function startNewGame(newMode, chosenColor, chosenLevel) {
        cancelAsyncWork();
        clearSelection();
        clearHints();
        reviewPly = -1;
        gameResult = null;
        mode = newMode;
        initialFen = Engine.START_FEN;
        state = Engine.createState(initialFen);
        uciMoves = [];
        sanMoves = [];

        if (mode === 'ai') {
            aiLevel = chosenLevel;
            if (chosenColor === 'random') {
                aiColor = (Math.random() < 0.5) ? BLACK : WHITE;
            } else if (chosenColor === 'black') {
                aiColor = WHITE;
            } else {
                aiColor = BLACK;
            }
            flipped = (aiColor === WHITE);
        } else {
            flipped = false;
        }

        renderAll();
        scheduleGameSave();

        if (mode === 'ai' && state.turn === aiColor) {
            triggerAIMove();
        }
    }

    function startPuzzle(bookId, index) {
        cancelAsyncWork();
        clearSelection();
        clearHints();
        reviewPly = -1;
        mode = 'puzzle';

        puzzleSession = Puzzles.loadPuzzle(bookId, index);
        if (!puzzleSession) {
            puzzleSession = Puzzles.loadPuzzle('mate1', 0);
        }
        puzzleProgress.activeBookId = puzzleSession.bookId;
        puzzleProgress.activeIndex = puzzleSession.index;
        flipped = (puzzleSession.solverColor === BLACK);

        renderAll();
        scheduleGameSave();
    }

    function doUndo() {
        if (mode === 'puzzle' || reviewPly !== -1) { return; }
        clearSelection();
        clearHints();

        if (aiThinking) {
            cancelAsyncWork();
            if (uciMoves.length >= 1) {
                Engine.unmakeMove(state);
                uciMoves.pop();
                sanMoves.pop();
            }
            renderAll();
            scheduleGameSave();
            return;
        }

        if (uciMoves.length === 0) { return; }
        gameResult = null;

        if (mode === 'ai') {
            // Undo back to human's turn
            if (state.turn !== aiColor && uciMoves.length >= 2) {
                Engine.unmakeMove(state);
                Engine.unmakeMove(state);
                uciMoves.pop(); uciMoves.pop();
                sanMoves.pop(); sanMoves.pop();
            } else {
                Engine.unmakeMove(state);
                uciMoves.pop();
                sanMoves.pop();
                if (state.turn === aiColor && uciMoves.length >= 1) {
                    Engine.unmakeMove(state);
                    uciMoves.pop();
                    sanMoves.pop();
                }
            }
        } else {
            Engine.unmakeMove(state);
            uciMoves.pop();
            sanMoves.pop();
        }

        renderAll();
        scheduleGameSave();
    }

    function doHint() {
        if (mode === 'puzzle') {
            if (!puzzleSession || puzzleSession.solved || puzzleSession.showingSolution) { return; }
            var h = Puzzles.getHint(puzzleSession);
            if (h) {
                hintFrom = h.from;
                hintTo = h.to;
                renderAll();
            }
            return;
        }
        if (gameResult || aiThinking || reviewPly !== -1) { return; }
        if (hintJob) { hintJob.cancel(); }
        showToast('Calculating hint...', 900);
        hintJob = AI.hintAsync(state, function (res) {
            hintJob = null;
            if (res && res.move) {
                hintFrom = res.move & 127;
                hintTo = (res.move >>> 7) & 127;
                renderAll();
                showToast('Hint: ' + Engine.moveToSAN(state, res.move), 1800);
            }
        });
    }

    function doPuzzleSolution() {
        if (!puzzleSession || puzzleSession.showingSolution) { return; }
        if (puzzleSession.solved) {
            var nextIdx = Puzzles.findNextUnsolved(
                puzzleSession.bookId,
                puzzleSession.index,
                puzzleProgress.solved[puzzleSession.bookId]
            );
            startPuzzle(puzzleSession.bookId, nextIdx);
            return;
        }

        var rem = Puzzles.getRemainingMoves(puzzleSession);
        if (rem.length === 0) { return; }
        puzzleSession.showingSolution = true;
        puzzleSession.hadError = true;
        puzzleProgress.streak = 0;
        clearSelection();
        clearHints();
        renderAll();

        var stepIdx = 0;
        function playNextSolMove() {
            if (!puzzleSession || stepIdx >= rem.length) {
                if (puzzleSession) {
                    puzzleSession.solved = true;
                    puzzleSession.showingSolution = false;
                    puzzleTimer = null;
                    renderAll();
                    scheduleGameSave();
                }
                return;
            }
            var m = Engine.uciToMove(puzzleSession.state, rem[stepIdx]);
            if (m) {
                Engine.makeMove(puzzleSession.state, m);
                puzzleSession.lastMove = m;
                puzzleSession.step++;
                renderAll();
            }
            stepIdx++;
            puzzleTimer = setTimeout(playNextSolMove, 360);
        }
        puzzleTimer = setTimeout(playNextSolMove, 160);
    }

    function doRefreshFlash() {
        dom.refreshFlash.className = 'refresh-flash';
        setTimeout(function () {
            dom.refreshFlash.className = 'refresh-flash white';
            setTimeout(function () {
                dom.refreshFlash.className = 'refresh-flash hidden';
            }, 95);
        }, 95);
    }

    // --- Modal Populate Helpers ---
    function syncNewModalUI() {
        $('mode-btn-ai').className = 'seg-btn' + (newModalDraft.mode === 'ai' ? ' active' : '');
        $('mode-btn-pass').className = 'seg-btn' + (newModalDraft.mode === 'pass' ? ' active' : '');
        $('mode-btn-puzzle').className = 'seg-btn' + (newModalDraft.mode === 'puzzle' ? ' active' : '');

        $('new-ai-opts').className = (newModalDraft.mode === 'ai') ? '' : 'hidden';
        $('new-pass-hint').className = (newModalDraft.mode === 'pass') ? 'form-hint' : 'form-hint hidden';
        $('new-puzzle-hint').className = (newModalDraft.mode === 'puzzle') ? 'form-hint' : 'form-hint hidden';

        $('color-btn-white').className = 'seg-btn' + (newModalDraft.aiColor === 'white' ? ' active' : '');
        $('color-btn-random').className = 'seg-btn' + (newModalDraft.aiColor === 'random' ? ' active' : '');
        $('color-btn-black').className = 'seg-btn' + (newModalDraft.aiColor === 'black' ? ' active' : '');

        var l;
        for (l = 1; l <= 4; l++) {
            $('lvl-btn-' + l).className = 'seg-btn' + (newModalDraft.aiLevel === l ? ' active' : '');
        }

        $('btn-start-mode').textContent = (newModalDraft.mode === 'puzzle') ? 'Choose Puzzle Book' : 'Start New Game';
        var showActive = (mode !== 'puzzle' && !gameResult && uciMoves.length > 0);
        $('active-game-controls').className = showActive ? 'two-col-row' : 'two-col-row hidden';
        $('btn-offer-draw').textContent = (mode === 'pass') ? 'Agree Draw' : 'Offer Draw';
    }

    function openNotationModal(tab) {
        var isExport = (tab === 'export');
        $('tab-moves').className = 'seg-btn' + (!isExport ? ' active' : '');
        $('tab-export').className = 'seg-btn' + (isExport ? ' active' : '');
        $('pane-moves').className = isExport ? 'hidden' : '';
        $('pane-export').className = isExport ? '' : 'hidden';

        // Populate move table
        var table = $('moves-table');
        while (table.firstChild) { table.removeChild(table.firstChild); }
        var total = sanMoves.length;
        var activePly = (reviewPly >= 0) ? reviewPly : total;
        var i, tr, tdNum, tdW, tdB;

        function bindPlyClick(cell, ply) {
            cell.onclick = function () {
                reviewPly = (ply >= total) ? -1 : ply;
                clearSelection();
                renderAll();
                openNotationModal('moves');
            };
        }

        for (i = 0; i < total; i += 2) {
            tr = document.createElement('tr');
            tdNum = document.createElement('td');
            tdNum.className = 'mv-num';
            tdNum.textContent = ((i >>> 1) + 1) + '.';
            tr.appendChild(tdNum);

            tdW = document.createElement('td');
            tdW.className = 'mv-cell' + (activePly === i + 1 ? ' active' : '');
            tdW.textContent = sanMoves[i];
            bindPlyClick(tdW, i + 1);
            tr.appendChild(tdW);

            tdB = document.createElement('td');
            if (i + 1 < total) {
                tdB.className = 'mv-cell' + (activePly === i + 2 ? ' active' : '');
                tdB.textContent = sanMoves[i + 1];
                bindPlyClick(tdB, i + 2);
            }
            tr.appendChild(tdB);
            table.appendChild(tr);
        }

        // Export FEN & PGN
        var active = getActiveState();
        $('export-fen').value = Engine.toFEN(active);
        $('export-pgn').value = Engine.exportPGN(initialFen, uciMoves, {
            white: (mode === 'ai' && aiColor === WHITE) ? 'Kindle AI' : 'White',
            black: (mode === 'ai' && aiColor === BLACK) ? 'Kindle AI' : 'Black',
            result: gameResult ? gameResult.result : '*'
        });

        openModal('modal-notation');
    }

    function renderPuzzleBooksModal(showGrid) {
        $('puzzle-streak-bar').textContent =
            'Streak: ' + (puzzleProgress.streak || 0) +
            ' · Best: ' + (puzzleProgress.bestStreak || 0) +
            ' · Lichess CC0';

        if (!showGrid) {
            $('puzzles-modal-title').textContent = 'Tactics Books';
            $('puzzles-books-view').className = '';
            $('puzzles-grid-view').className = 'hidden';

            var listEl = $('books-list');
            while (listEl.firstChild) { listEl.removeChild(listEl.firstChild); }
            var books = Puzzles.getBooks();
            var i, b, solvedCount, btn, tDiv, mDiv;
            for (i = 0; i < books.length; i++) {
                b = books[i];
                solvedCount = Puzzles.countBits(puzzleProgress.solved[b.id], b.count);
                btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'book-btn' + (puzzleBrowseBookId === b.id ? ' active' : '');

                tDiv = document.createElement('div');
                tDiv.className = 'book-title';
                tDiv.textContent = b.title;

                mDiv = document.createElement('div');
                mDiv.className = 'book-meta';
                mDiv.textContent = solvedCount + ' / ' + b.count + ' solved · ' + b.desc;

                btn.appendChild(tDiv);
                btn.appendChild(mDiv);
                (function (bookId) {
                    btn.onclick = function () {
                        puzzleBrowseBookId = bookId;
                        puzzleBrowsePage = 0;
                        renderPuzzleBooksModal(true);
                    };
                }(b.id));
                listEl.appendChild(btn);
            }
        } else {
            var book = Puzzles.getBook(puzzleBrowseBookId);
            $('puzzles-modal-title').textContent = book.title;
            $('puzzles-books-view').className = 'hidden';
            $('puzzles-grid-view').className = '';

            var totalPages = Math.max(1, Math.ceil(book.items.length / PUZZLES_PER_PAGE));
            if (puzzleBrowsePage >= totalPages) { puzzleBrowsePage = totalPages - 1; }
            if (puzzleBrowsePage < 0) { puzzleBrowsePage = 0; }
            $('grid-page-label').textContent = (puzzleBrowsePage + 1) + ' / ' + totalPages;

            var gridEl = $('puzzles-grid');
            while (gridEl.firstChild) { gridEl.removeChild(gridEl.firstChild); }
            var start = puzzleBrowsePage * PUZZLES_PER_PAGE;
            var end = Math.min(book.items.length, start + PUZZLES_PER_PAGE);
            var solvedHex = puzzleProgress.solved[book.id] || '';
            var idx, tile, isSolved, isCur;

            for (idx = start; idx < end; idx++) {
                isSolved = Puzzles.isBitSet(solvedHex, idx);
                isCur = (mode === 'puzzle' && puzzleSession && puzzleSession.bookId === book.id && puzzleSession.index === idx);
                tile = document.createElement('button');
                tile.type = 'button';
                tile.className = 'pz-tile' + (isSolved ? ' solved' : '') + (isCur ? ' current' : '');
                tile.textContent = '#' + (idx + 1) + (isSolved ? ' ✓' : '') + '\n' + book.items[idx][2];
                (function (bId, pIdx) {
                    tile.onclick = function () {
                        closeModal('modal-puzzles');
                        startPuzzle(bId, pIdx);
                    };
                }(book.id, idx));
                gridEl.appendChild(tile);
            }
        }

        openModal('modal-puzzles');
    }

    function syncSettingsModalUI() {
        $('toggle-purebw').textContent = settings.pureBw ? 'ON' : 'OFF';
        $('toggle-purebw').className = 'btn-toggle' + (settings.pureBw ? ' on' : '');

        $('hatch-auto').className = 'seg-btn' + (!settings.alwaysHatch ? ' active' : '');
        $('hatch-always').className = 'seg-btn' + (settings.alwaysHatch ? ' active' : '');

        $('toggle-dots').textContent = settings.showDots ? 'ON' : 'OFF';
        $('toggle-dots').className = 'btn-toggle' + (settings.showDots ? ' on' : '');

        $('toggle-drag').textContent = settings.dragEnabled ? 'ON' : 'OFF';
        $('toggle-drag').className = 'btn-toggle' + (settings.dragEnabled ? ' on' : '');

        $('toggle-coords').textContent = settings.showCoords ? 'ON' : 'OFF';
        $('toggle-coords').className = 'btn-toggle' + (settings.showCoords ? ' on' : '');

        var lines = [];
        var l, lvl, b;
        for (l = 1; l <= 4; l++) {
            lvl = AI.LEVELS[l];
            b = stats[l] || { wins: 0, draws: 0, losses: 0 };
            lines.push(lvl.label + ': ' + b.wins + 'W / ' + b.draws + 'D / ' + b.losses + 'L');
        }
        $('stats-summary').textContent = lines.join('   |   ');

        var perfEl = $('perf-summary');
        if (perfEl) {
            if (perfLog.length === 0) {
                perfEl.textContent = 'No events yet.';
            } else {
                var pLines = [];
                var startP = Math.max(0, perfLog.length - 4);
                var pIdx, pe;
                for (pIdx = perfLog.length - 1; pIdx >= startP; pIdx--) {
                    pe = perfLog[pIdx];
                    if (pe.type === 'ai') {
                        pLines.push('AI(' + pe.source + '): ' + pe.elapsedMs + 'ms d' + pe.depth + ' slice=' + pe.maxSliceMs + 'ms');
                    } else {
                        pLines.push(pe.type + ': ' + pe.totalMs + 'ms (js=' + pe.logicMs + ' dom=' + pe.boardMs + ' hud=' + pe.hudMs + ' sq=' + pe.sqChanged + ')');
                    }
                }
                perfEl.textContent = pLines.join('  |  ');
            }
        }
    }

    function bindEvents() {
        // Generic modal close buttons
        var closeBtns = document.querySelectorAll('[data-close]');
        var i;
        for (i = 0; i < closeBtns.length; i++) {
            (function (btn) {
                btn.onclick = function () {
                    closeModal(btn.getAttribute('data-close'));
                };
            }(closeBtns[i]));
        }

        // Top HUD
        dom.btnNew.onclick = function () {
            newModalDraft.mode = mode;
            newModalDraft.aiColor = settings.aiColor || 'white';
            newModalDraft.aiLevel = aiLevel;
            syncNewModalUI();
            openModal('modal-new');
        };
        dom.btnSettings.onclick = function () {
            syncSettingsModalUI();
            openModal('modal-settings');
        };
        dom.btnExit.onclick = function () {
            Storage.flush();
            Kindle.exitApp();
        };

        // Info Strip
        dom.stripInfo.onclick = function (e) {
            if (e && e.target === dom.btnInfoAction) { return; }
            if (mode !== 'puzzle') {
                openNotationModal('moves');
            }
        };
        dom.btnInfoAction.onclick = function () {
            if (reviewPly >= 0) {
                reviewPly = -1;
                renderAll();
                return;
            }
            if (mode === 'puzzle' && puzzleSession && puzzleSession.solved) {
                var nextIdx = Puzzles.findNextUnsolved(
                    puzzleSession.bookId,
                    puzzleSession.index,
                    puzzleProgress.solved[puzzleSession.bookId]
                );
                startPuzzle(puzzleSession.bookId, nextIdx);
            }
        };

        // Bottom Action Bar
        dom.act1.onclick = function () {
            if (mode === 'puzzle') {
                puzzleBrowseBookId = puzzleSession ? puzzleSession.bookId : (puzzleProgress.activeBookId || 'mate1');
                puzzleBrowsePage = puzzleSession ? Math.floor(puzzleSession.index / PUZZLES_PER_PAGE) : 0;
                renderPuzzleBooksModal(false);
            } else {
                doUndo();
            }
        };
        dom.act2.onclick = function () { doHint(); };
        dom.act3.onclick = function () {
            if (mode === 'puzzle') {
                if (puzzleSession) { startPuzzle(puzzleSession.bookId, puzzleSession.index); }
            } else {
                flipped = !flipped;
                renderAll();
                scheduleGameSave();
            }
        };
        dom.act4.onclick = function () {
            if (mode === 'puzzle') {
                doPuzzleSolution();
            } else {
                openNotationModal('moves');
            }
        };
        dom.act5.onclick = function () { doRefreshFlash(); };

        // New Game Modal
        $('mode-btn-ai').onclick = function () { newModalDraft.mode = 'ai'; syncNewModalUI(); };
        $('mode-btn-pass').onclick = function () { newModalDraft.mode = 'pass'; syncNewModalUI(); };
        $('mode-btn-puzzle').onclick = function () { newModalDraft.mode = 'puzzle'; syncNewModalUI(); };

        $('color-btn-white').onclick = function () { newModalDraft.aiColor = 'white'; syncNewModalUI(); };
        $('color-btn-random').onclick = function () { newModalDraft.aiColor = 'random'; syncNewModalUI(); };
        $('color-btn-black').onclick = function () { newModalDraft.aiColor = 'black'; syncNewModalUI(); };

        for (i = 1; i <= 4; i++) {
            (function (lvl) {
                $('lvl-btn-' + lvl).onclick = function () {
                    newModalDraft.aiLevel = lvl;
                    syncNewModalUI();
                };
            }(i));
        }

        $('btn-start-mode').onclick = function () {
            closeModal('modal-new');
            settings.aiColor = newModalDraft.aiColor;
            settings.aiLevel = newModalDraft.aiLevel;
            Storage.saveSettings(settings);

            if (newModalDraft.mode === 'puzzle') {
                if (mode !== 'puzzle') {
                    startPuzzle(puzzleProgress.activeBookId || 'mate1', puzzleProgress.activeIndex || 0);
                }
                puzzleBrowseBookId = puzzleProgress.activeBookId || 'mate1';
                renderPuzzleBooksModal(false);
            } else {
                startNewGame(newModalDraft.mode, newModalDraft.aiColor, newModalDraft.aiLevel);
            }
        };

        $('btn-resign').onclick = function () {
            closeModal('modal-new');
            cancelAsyncWork();
            var loser = (mode === 'ai') ? (aiColor === WHITE ? BLACK : WHITE) : state.turn;
            var winner = (loser === WHITE) ? BLACK : WHITE;
            gameResult = {
                result: (winner === WHITE) ? '1-0' : '0-1',
                reason: 'resign',
                winner: winner
            };
            recordAIStatsIfNeeded(gameResult);
            renderAll();
            scheduleGameSave();
            openGameOverModal(gameResult);
        };

        $('btn-offer-draw').onclick = function () {
            closeModal('modal-new');
            if (mode === 'pass' || AI.shouldAcceptDraw(state, aiColor)) {
                cancelAsyncWork();
                gameResult = { result: '1/2-1/2', reason: 'draw_agreed', winner: 0 };
                recordAIStatsIfNeeded(gameResult);
                renderAll();
                scheduleGameSave();
                openGameOverModal(gameResult);
            } else {
                showToast('AI declines the draw offer', 1800);
            }
        };

        // Promotion Modal
        var promoBtns = document.querySelectorAll('.btn-promo');
        for (i = 0; i < promoBtns.length; i++) {
            (function (btn) {
                btn.onclick = function () {
                    if (!pendingPromo) { return; }
                    var want = parseInt(btn.getAttribute('data-promo'), 10);
                    var j, chosen = pendingPromo.moves[0];
                    for (j = 0; j < pendingPromo.moves.length; j++) {
                        if (((pendingPromo.moves[j] >>> 14) & 7) === want) {
                            chosen = pendingPromo.moves[j];
                            break;
                        }
                    }
                    pendingPromo = null;
                    closeModal('modal-promo');
                    executeMove(chosen);
                };
            }(promoBtns[i]));
        }
        $('btn-promo-cancel').onclick = function () {
            pendingPromo = null;
            closeModal('modal-promo');
            clearSelection();
            renderAll();
        };

        // Notation Modal
        $('tab-moves').onclick = function () { openNotationModal('moves'); };
        $('tab-export').onclick = function () { openNotationModal('export'); };
        $('rev-first').onclick = function () { reviewPly = 0; clearSelection(); renderAll(); openNotationModal('moves'); };
        $('rev-prev').onclick = function () {
            var cur = (reviewPly >= 0) ? reviewPly : uciMoves.length;
            reviewPly = Math.max(0, cur - 1);
            clearSelection(); renderAll(); openNotationModal('moves');
        };
        $('rev-next').onclick = function () {
            if (reviewPly < 0) { return; }
            reviewPly++;
            if (reviewPly >= uciMoves.length) { reviewPly = -1; }
            clearSelection(); renderAll(); openNotationModal('moves');
        };
        $('rev-last').onclick = function () { reviewPly = -1; clearSelection(); renderAll(); openNotationModal('moves'); };

        // Puzzle Books Modal
        $('btn-books-back').onclick = function () { renderPuzzleBooksModal(false); };
        $('btn-next-unsolved').onclick = function () {
            var solvedHex = puzzleProgress.solved[puzzleBrowseBookId] || '';
            var curIdx = (puzzleSession && puzzleSession.bookId === puzzleBrowseBookId) ? puzzleSession.index : -1;
            var nextIdx = Puzzles.findNextUnsolved(puzzleBrowseBookId, curIdx, solvedHex);
            closeModal('modal-puzzles');
            startPuzzle(puzzleBrowseBookId, nextIdx);
        };
        $('btn-grid-prev').onclick = function () {
            if (puzzleBrowsePage > 0) {
                puzzleBrowsePage--;
                renderPuzzleBooksModal(true);
            }
        };
        $('btn-grid-next').onclick = function () {
            var book = Puzzles.getBook(puzzleBrowseBookId);
            var totalPages = Math.max(1, Math.ceil(book.items.length / PUZZLES_PER_PAGE));
            if (puzzleBrowsePage + 1 < totalPages) {
                puzzleBrowsePage++;
                renderPuzzleBooksModal(true);
            }
        };

        // Settings Modal
        $('toggle-purebw').onclick = function () {
            settings.pureBw = !settings.pureBw;
            Storage.saveSettings(settings);
            applyBodyThemeClasses();
            syncSettingsModalUI();
            renderAll();
        };
        $('hatch-auto').onclick = function () {
            settings.alwaysHatch = false;
            Storage.saveSettings(settings);
            syncSettingsModalUI();
            renderAll();
        };
        $('hatch-always').onclick = function () {
            settings.alwaysHatch = true;
            Storage.saveSettings(settings);
            syncSettingsModalUI();
            renderAll();
        };
        $('toggle-dots').onclick = function () {
            settings.showDots = !settings.showDots;
            Storage.saveSettings(settings);
            syncSettingsModalUI();
            renderAll();
        };
        $('toggle-drag').onclick = function () {
            settings.dragEnabled = !settings.dragEnabled;
            Storage.saveSettings(settings);
            syncSettingsModalUI();
        };
        $('toggle-coords').onclick = function () {
            settings.showCoords = !settings.showCoords;
            Storage.saveSettings(settings);
            syncSettingsModalUI();
            renderAll();
        };
        $('btn-reset-data').onclick = function () {
            Storage.resetAllData();
            stats = Storage.loadStats();
            puzzleProgress = Storage.loadPuzzles();
            syncSettingsModalUI();
            showToast('Progress reset', 1500);
        };

        // Game Over Modal
        $('btn-go-rematch').onclick = function () {
            closeModal('modal-gameover');
            if (mode === 'ai') {
                var nextHumanColor = (aiColor === WHITE) ? 'white' : 'black';
                startNewGame('ai', nextHumanColor, aiLevel);
            } else {
                startNewGame('pass');
            }
        };
        $('btn-go-review').onclick = function () {
            closeModal('modal-gameover');
        };
        $('btn-go-new').onclick = function () {
            closeModal('modal-gameover');
            dom.btnNew.onclick();
        };

        // Lifecycle & Resize
        window.addEventListener('resize', function () {
            if (resizeTimer) { clearTimeout(resizeTimer); }
            resizeTimer = setTimeout(function () {
                resizeTimer = null;
                renderer.computeLayout();
                renderAll();
            }, 60);
        }, false);

        window.addEventListener('blur', Storage.flush, false);
        window.addEventListener('pagehide', Storage.flush, false);
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) {
                Storage.flush();
            }
        }, false);
    }

    function restoreSavedSession() {
        var saved = Storage.loadGame();
        if (saved && (saved.mode === 'ai' || saved.mode === 'pass')) {
            mode = saved.mode;
            flipped = !!saved.flipped;
            aiColor = (saved.aiColor === WHITE) ? WHITE : BLACK;
            aiLevel = (saved.aiLevel >= 1 && saved.aiLevel <= 4) ? saved.aiLevel : (settings.aiLevel || 2);
            initialFen = saved.initialFen || Engine.START_FEN;
            state = Engine.createState(initialFen);
            uciMoves = [];
            sanMoves = [];
            gameResult = saved.result || null;

            var list = saved.uciMoves || [];
            var i, m, san;
            for (i = 0; i < list.length; i++) {
                m = Engine.uciToMove(state, list[i]);
                if (!m) { break; }
                san = Engine.moveToSAN(state, m);
                Engine.makeMove(state, m);
                uciMoves.push(list[i]);
                sanMoves.push(san);
            }
            renderAll();
            if (mode === 'ai' && !gameResult && state.turn === aiColor) {
                triggerAIMove();
            }
            return;
        }
        startNewGame('ai', settings.aiColor || 'white', settings.aiLevel || 2);
    }

    function init() {
        Kindle.init();
        if (Kindle.isKindle()) {
            dom.btnExit.className = 'btn-hud';
        }

        applyBodyThemeClasses();

        renderer = Renderer.create({
            playfieldEl: dom.playfield,
            boardAreaEl: dom.boardArea,
            boardEl: dom.boardDom,
            stripTopEl: dom.stripTop,
            stripBottomEl: dom.stripBottom,
            stripInfoEl: dom.stripInfo,
            dragGhostEl: dom.dragGhost
        });
        renderer.computeLayout();

        inputCtrl = Input.create(dom.boardDom, renderer, {
            isInputLocked: function () { return !isHumanTurn(); },
            isFlipped: function () { return flipped; },
            isDragEnabled: function () { return !!settings.dragEnabled; },
            getMovablePiece: function (sq) {
                var active = getActiveState();
                var p = active.board[sq];
                return (p && (p & Engine.COLOR_MASK) === active.turn) ? p : 0;
            },
            onSelectSquare: function (sq) { selectSquare(sq); },
            onTapSquare: handleTapSquare,
            onMoveAttempt: tryMoveSquares,
            onRenderNeeded: renderAll,
            onLockedTap: function () {
                if (aiThinking) {
                    showToast('AI is thinking...', 900);
                } else if (reviewPly >= 0) {
                    showToast('Tap Live to exit review', 1200);
                }
            }
        });

        bindEvents();
        restoreSavedSession();
        setTimeout(function () {
            if (root.ChessOpenings && typeof root.ChessOpenings.warmup === 'function') {
                root.ChessOpenings.warmup();
            }
        }, 250);
    }

    // Dev / preview hook
    root.__chess = {
        togglePureBw: function () {
            settings.pureBw = !settings.pureBw;
            Storage.saveSettings(settings);
            applyBodyThemeClasses();
            renderAll();
            return settings.pureBw;
        },
        openPuzzles: function () {
            startPuzzle(puzzleProgress.activeBookId || 'mate1', puzzleProgress.activeIndex || 0);
        },
        openAI: function () {
            startNewGame('ai', 'white', settings.aiLevel || 2);
        },
        doRefresh: doRefreshFlash,
        getPerf: function () {
            return perfLog.slice(0);
        }
    };

    init();
}(this));
