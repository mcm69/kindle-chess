(function (root) {
    'use strict';

    var Pieces = root.ChessPieces;
    var FILES = 'abcdefgh';
    var RANKS = '87654321';

    function create(opts) {
        var playfieldEl = opts.playfieldEl;
        var boardAreaEl = opts.boardAreaEl;
        var boardEl = opts.boardEl;
        var stripTopEl = opts.stripTopEl;
        var stripBottomEl = opts.stripBottomEl;
        var stripInfoEl = opts.stripInfoEl;
        var dragGhostEl = opts.dragGhostEl;

        var squares = []; // 64 DOM slot objects (visual row 0..7, col 0..7)
        var layout = {
            boardX: 0,
            boardY: 0,
            boardSize: 320,
            sqSize: 40
        };
        var cachedRect = { left: 0, top: 0, width: 320, height: 320 };
        var dragHiddenSq = -1;

        function buildBoardDom() {
            boardEl.innerHTML = '';
            squares = [];
            var r, c, sqEl, hatchEl, cueEl, pieceEl, dotEl, coordRank, coordFile;
            for (r = 0; r < 8; r++) {
                for (c = 0; c < 8; c++) {
                    sqEl = document.createElement('div');
                    sqEl.className = 'sq';

                    hatchEl = document.createElement('div');
                    hatchEl.className = 'sq-hatch hidden';
                    sqEl.appendChild(hatchEl);

                    cueEl = document.createElement('div');
                    cueEl.className = 'sq-cue';
                    sqEl.appendChild(cueEl);

                    pieceEl = document.createElement('div');
                    pieceEl.className = 'sq-piece';
                    sqEl.appendChild(pieceEl);

                    dotEl = document.createElement('div');
                    dotEl.className = 'sq-dot';
                    sqEl.appendChild(dotEl);

                    coordRank = document.createElement('span');
                    coordRank.className = 'sq-coord sq-coord-rank hidden';
                    sqEl.appendChild(coordRank);

                    coordFile = document.createElement('span');
                    coordFile.className = 'sq-coord sq-coord-file hidden';
                    sqEl.appendChild(coordFile);

                    boardEl.appendChild(sqEl);
                    squares.push({
                        el: sqEl,
                        hatchEl: hatchEl,
                        hatchBuilt: false,
                        cueEl: cueEl,
                        pieceEl: pieceEl,
                        dotEl: dotEl,
                        coordRank: coordRank,
                        coordFile: coordFile,
                        lastPieceSig: '',
                        lastClassSig: '',
                        lastCoordSig: '',
                        lastHatch: false
                    });
                }
            }
        }

        function computeLayout() {
            var pfW = playfieldEl.clientWidth || 360;
            var pfH = playfieldEl.clientHeight || 480;
            var topH = stripTopEl ? stripTopEl.offsetHeight : 0;
            var botH = stripBottomEl ? stripBottomEl.offsetHeight : 0;
            var infoH = stripInfoEl ? stripInfoEl.offsetHeight : 0;

            var boardWrapEl = boardEl.parentNode;
            var borderExtra = 0;
            var infoMargin = 0;
            if (root.getComputedStyle) {
                if (boardWrapEl) {
                    borderExtra = (parseInt(root.getComputedStyle(boardWrapEl, null).borderTopWidth, 10) || 0) * 2;
                }
                if (stripInfoEl) {
                    infoMargin = parseInt(root.getComputedStyle(stripInfoEl, null).marginTop, 10) || 0;
                }
            }

            var pad = (pfW >= 1500) ? 32 : (pfW >= 900 ? 20 : 10);
            var availW = Math.max(160, pfW - borderExtra - pad * 2);
            var availH = Math.max(160, pfH - topH - botH - infoH - infoMargin - borderExtra - pad);
            var boardSize = Math.floor(Math.min(availW, availH) / 8) * 8;
            var sqSize = boardSize / 8;

            var totalW = boardSize + borderExtra;
            var totalContentH = topH + boardSize + borderExtra + botH + infoMargin + infoH;
            var topMargin = Math.max(0, Math.floor((pfH - totalContentH) / 2));

            boardAreaEl.style.top = topMargin + 'px';
            boardAreaEl.style.width = totalW + 'px';
            boardAreaEl.style.left = Math.floor((pfW - totalW) / 2) + 'px';

            if (boardWrapEl) {
                boardWrapEl.style.width = boardSize + 'px';
                boardWrapEl.style.height = boardSize + 'px';
            }

            boardEl.style.width = boardSize + 'px';
            boardEl.style.height = boardSize + 'px';

            var r, c, cell, idx;
            for (r = 0; r < 8; r++) {
                for (c = 0; c < 8; c++) {
                    idx = (r * 8) + c;
                    cell = squares[idx];
                    cell.el.style.left = (c * sqSize) + 'px';
                    cell.el.style.top = (r * sqSize) + 'px';
                    cell.el.style.width = sqSize + 'px';
                    cell.el.style.height = sqSize + 'px';
                }
            }

            if (dragGhostEl) {
                dragGhostEl.style.width = sqSize + 'px';
                dragGhostEl.style.height = sqSize + 'px';
            }

            var rect = boardEl.getBoundingClientRect();
            cachedRect = {
                left: rect.left,
                top: rect.top,
                width: rect.width || boardSize,
                height: rect.height || boardSize
            };
            layout = {
                boardX: rect.left,
                boardY: rect.top,
                boardSize: boardSize,
                sqSize: sqSize
            };
            return layout;
        }

        function getLayout() {
            return layout;
        }

        function visualToSq(row, col, flipped) {
            var rank = flipped ? (7 - row) : row;
            var file = flipped ? (7 - col) : col;
            return (rank << 4) | file;
        }

        function hitTest(clientX, clientY, flipped) {
            var x = clientX - cachedRect.left;
            var y = clientY - cachedRect.top;
            if (x < 0 || y < 0 || x >= cachedRect.width || y >= cachedRect.height) {
                return -1;
            }
            var sqW = cachedRect.width / 8;
            var sqH = cachedRect.height / 8;
            var col = Math.floor(x / sqW);
            var row = Math.floor(y / sqH);
            if (col < 0 || col > 7 || row < 0 || row > 7) {
                return -1;
            }
            return visualToSq(row, col, flipped);
        }

        function render(view) {
            var board = view.state.board;
            var flipped = !!view.flipped;
            var useHatch = !!view.useHatch;
            var showCoords = !!view.showCoords;
            var selectedSq = view.selectedSq;
            var lastFrom = view.lastFrom;
            var lastTo = view.lastTo;
            var hintFrom = view.hintFrom;
            var hintTo = view.hintTo;
            var checkSq = view.checkSq;
            var legalTargets = view.legalTargets || {};

            var r, c, idx, sq, rank, file, isDark, piece, displayPiece;
            var cell, cls, dotType, rankLabel, fileLabel, coordSig, classSig, pieceSig;
            var changedSquares = 0;

            for (r = 0; r < 8; r++) {
                for (c = 0; c < 8; c++) {
                    idx = (r * 8) + c;
                    cell = squares[idx];
                    rank = flipped ? (7 - r) : r;
                    file = flipped ? (7 - c) : c;
                    sq = (rank << 4) | file;
                    isDark = ((rank + file) & 1) === 1;

                    piece = board[sq];
                    displayPiece = (sq === dragHiddenSq) ? 0 : piece;
                    var sqDirty = false;

                    // 1. Lazy hatch SVG & visibility (only created when Hatch mode is enabled)
                    var wantHatch = isDark && useHatch;
                    if (cell.lastHatch !== wantHatch) {
                        cell.lastHatch = wantHatch;
                        if (wantHatch && !cell.hatchBuilt) {
                            cell.hatchBuilt = true;
                            cell.hatchEl.appendChild(Pieces.createHatchSvg());
                        }
                        cell.hatchEl.className = wantHatch ? 'sq-hatch' : 'sq-hatch hidden';
                        sqDirty = true;
                    }

                    // 2. Square CSS classes (color + state cues + zero-SVG legal move dot/ring)
                    dotType = legalTargets[sq] || '';
                    cls = 'sq ' + (isDark ? 'sq-dark' : 'sq-light');
                    if (sq === lastFrom || sq === lastTo) { cls += ' sq-last'; }
                    if (sq === hintFrom || sq === hintTo) { cls += ' sq-hint'; }
                    if (sq === selectedSq) { cls += ' sq-selected'; }
                    if (sq === checkSq) { cls += ' sq-check'; }
                    if (dotType === 'quiet') { cls += ' sq-quiet'; }
                    else if (dotType === 'capture') { cls += ' sq-cap'; }

                    classSig = cls;
                    if (cell.lastClassSig !== classSig) {
                        cell.lastClassSig = classSig;
                        cell.el.className = cls;
                        sqDirty = true;
                    }

                    // 3. Piece SVG (only rebuilt when piece code changes; cloned from cache)
                    pieceSig = String(displayPiece);
                    if (cell.lastPieceSig !== pieceSig) {
                        cell.lastPieceSig = pieceSig;
                        while (cell.pieceEl.firstChild) {
                            cell.pieceEl.removeChild(cell.pieceEl.firstChild);
                        }
                        if (displayPiece) {
                            cell.pieceEl.appendChild(Pieces.buildPieceSvg(displayPiece, 'piece-svg'));
                        }
                        sqDirty = true;
                    }

                    // 4. Coordinate labels on left column & bottom row
                    rankLabel = (showCoords && c === 0) ? RANKS.charAt(rank) : '';
                    fileLabel = (showCoords && r === 7) ? FILES.charAt(file) : '';
                    coordSig = rankLabel + '|' + fileLabel;
                    if (cell.lastCoordSig !== coordSig) {
                        cell.lastCoordSig = coordSig;
                        if (rankLabel) {
                            cell.coordRank.textContent = rankLabel;
                            cell.coordRank.className = 'sq-coord sq-coord-rank';
                        } else {
                            cell.coordRank.textContent = '';
                            cell.coordRank.className = 'sq-coord sq-coord-rank hidden';
                        }
                        if (fileLabel) {
                            cell.coordFile.textContent = fileLabel;
                            cell.coordFile.className = 'sq-coord sq-coord-file';
                        } else {
                            cell.coordFile.textContent = '';
                            cell.coordFile.className = 'sq-coord sq-coord-file hidden';
                        }
                        sqDirty = true;
                    }

                    if (sqDirty) {
                        changedSquares++;
                    }
                }
            }

            return { changedSquares: changedSquares };
        }

        function showDragGhost(pieceCode, sq, clientX, clientY) {
            if (!dragGhostEl) { return; }
            dragHiddenSq = sq;
            while (dragGhostEl.firstChild) {
                dragGhostEl.removeChild(dragGhostEl.firstChild);
            }
            dragGhostEl.appendChild(Pieces.buildPieceSvg(pieceCode, 'piece-svg'));
            moveDragGhost(clientX, clientY);
            dragGhostEl.className = 'drag-ghost';
        }

        function moveDragGhost(clientX, clientY) {
            if (!dragGhostEl) { return; }
            var pfRect = playfieldEl.getBoundingClientRect();
            var half = Math.round(layout.sqSize / 2);
            dragGhostEl.style.left = Math.round(clientX - pfRect.left - half) + 'px';
            dragGhostEl.style.top = Math.round(clientY - pfRect.top - half) + 'px';
        }

        function hideDragGhost() {
            dragHiddenSq = -1;
            if (dragGhostEl) {
                dragGhostEl.className = 'drag-ghost hidden';
                while (dragGhostEl.firstChild) {
                    dragGhostEl.removeChild(dragGhostEl.firstChild);
                }
            }
        }

        buildBoardDom();

        return {
            computeLayout: computeLayout,
            getLayout: getLayout,
            hitTest: hitTest,
            render: render,
            showDragGhost: showDragGhost,
            moveDragGhost: moveDragGhost,
            hideDragGhost: hideDragGhost
        };
    }

    root.ChessRenderer = {
        create: create
    };
}(this));
