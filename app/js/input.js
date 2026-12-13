(function (root) {
    'use strict';

    function create(boardEl, renderer, callbacks) {
        var DRAG_UPDATE_MS = 110;
        var TOUCH_MOUSE_DEDUPE_MS = 500;

        var activePointer = null;
        var lastTouchEndMs = 0;
        var dragTimer = null;
        var latestDragPos = null;

        function getDragThreshold() {
            var layout = renderer.getLayout();
            var sq = layout ? layout.sqSize : 48;
            return Math.max(14, Math.round(sq * 0.18));
        }

        function cancelDragTimer() {
            if (dragTimer) {
                clearTimeout(dragTimer);
                dragTimer = null;
            }
            latestDragPos = null;
        }

        function flushDragUpdate() {
            dragTimer = null;
            if (!activePointer || !activePointer.dragging || !latestDragPos) {
                return;
            }
            var pos = latestDragPos;
            latestDragPos = null;
            renderer.moveDragGhost(pos.x, pos.y);
        }

        function handlePointerDown(clientX, clientY) {
            cancelDragTimer();
            if (callbacks.isInputLocked && callbacks.isInputLocked()) {
                if (callbacks.onLockedTap) {
                    callbacks.onLockedTap();
                }
                return;
            }

            var sq = renderer.hitTest(clientX, clientY, callbacks.isFlipped());
            var piece = (sq >= 0) ? callbacks.getMovablePiece(sq) : 0;

            activePointer = {
                startX: clientX,
                startY: clientY,
                sq: sq,
                piece: piece,
                dragging: false
            };
        }

        function handlePointerMove(clientX, clientY) {
            if (!activePointer || !activePointer.piece || !callbacks.isDragEnabled()) {
                return;
            }
            if (!activePointer.dragging) {
                var dx = clientX - activePointer.startX;
                var dy = clientY - activePointer.startY;
                var thresh = getDragThreshold();
                if (dx * dx + dy * dy >= thresh * thresh) {
                    activePointer.dragging = true;
                    latestDragPos = { x: clientX, y: clientY };
                    if (callbacks.onSelectSquare) {
                        callbacks.onSelectSquare(activePointer.sq);
                    }
                    renderer.showDragGhost(activePointer.piece, activePointer.sq, clientX, clientY);
                    if (callbacks.onRenderNeeded) {
                        callbacks.onRenderNeeded();
                    }
                    return;
                }
            }

            if (activePointer.dragging) {
                // Coalesce drag repaints; never repaint board synchronously inside touchmove
                latestDragPos = { x: clientX, y: clientY };
                if (!dragTimer) {
                    dragTimer = setTimeout(flushDragUpdate, DRAG_UPDATE_MS);
                }
            }
        }

        function handlePointerUp(clientX, clientY) {
            cancelDragTimer();
            if (!activePointer) {
                return;
            }
            var ptr = activePointer;
            activePointer = null;

            if (ptr.dragging) {
                var dropSq = renderer.hitTest(clientX, clientY, callbacks.isFlipped());
                renderer.hideDragGhost();
                if (dropSq >= 0 && dropSq !== ptr.sq && callbacks.onMoveAttempt) {
                    if (!callbacks.onMoveAttempt(ptr.sq, dropSq)) {
                        if (callbacks.onRenderNeeded) {
                            callbacks.onRenderNeeded();
                        }
                    }
                } else {
                    if (callbacks.onRenderNeeded) {
                        callbacks.onRenderNeeded();
                    }
                }
                return;
            }

            if (ptr.sq >= 0 && callbacks.onTapSquare) {
                callbacks.onTapSquare(ptr.sq);
            }
        }

        function onTouchStart(e) {
            if (!e.touches || e.touches.length === 0) {
                return;
            }
            e.preventDefault();
            handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
        }

        function onTouchMove(e) {
            if (!e.touches || e.touches.length === 0) {
                return;
            }
            e.preventDefault();
            handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
        }

        function onTouchEnd(e) {
            e.preventDefault();
            lastTouchEndMs = Date.now();
            var touch = (e.changedTouches && e.changedTouches.length > 0) ? e.changedTouches[0] : null;
            if (!touch) {
                cancelDragTimer();
                activePointer = null;
                renderer.hideDragGhost();
                if (callbacks.onRenderNeeded) {
                    callbacks.onRenderNeeded();
                }
                return;
            }
            handlePointerUp(touch.clientX, touch.clientY);
        }

        function onTouchCancel() {
            cancelDragTimer();
            activePointer = null;
            renderer.hideDragGhost();
            if (callbacks.onRenderNeeded) {
                callbacks.onRenderNeeded();
            }
        }

        function onMouseDown(e) {
            if (Date.now() - lastTouchEndMs < TOUCH_MOUSE_DEDUPE_MS) {
                return;
            }
            if (e.button !== 0) {
                return;
            }
            handlePointerDown(e.clientX, e.clientY);
        }

        function onMouseMove(e) {
            if (!activePointer) {
                return;
            }
            handlePointerMove(e.clientX, e.clientY);
        }

        function onMouseUp(e) {
            if (Date.now() - lastTouchEndMs < TOUCH_MOUSE_DEDUPE_MS) {
                return;
            }
            if (!activePointer) {
                return;
            }
            handlePointerUp(e.clientX, e.clientY);
        }

        boardEl.addEventListener('touchstart', onTouchStart, false);
        boardEl.addEventListener('touchmove', onTouchMove, false);
        boardEl.addEventListener('touchend', onTouchEnd, false);
        boardEl.addEventListener('touchcancel', onTouchCancel, false);

        boardEl.addEventListener('mousedown', onMouseDown, false);
        window.addEventListener('mousemove', onMouseMove, false);
        window.addEventListener('mouseup', onMouseUp, false);

        return {
            destroy: function () {
                cancelDragTimer();
                boardEl.removeEventListener('touchstart', onTouchStart, false);
                boardEl.removeEventListener('touchmove', onTouchMove, false);
                boardEl.removeEventListener('touchend', onTouchEnd, false);
                boardEl.removeEventListener('touchcancel', onTouchCancel, false);
                boardEl.removeEventListener('mousedown', onMouseDown, false);
                window.removeEventListener('mousemove', onMouseMove, false);
                window.removeEventListener('mouseup', onMouseUp, false);
            }
        };
    }

    root.ChessInput = {
        create: create
    };
}(this));
