(function (root) {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';

    // Piece codes matching ChessEngine (WHITE=8, BLACK=16, PAWN=1..KING=6)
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

    function el(tag, attrs) {
        var node = document.createElementNS(SVG_NS, tag);
        var k;
        if (attrs) {
            for (k in attrs) {
                if (attrs.hasOwnProperty(k)) {
                    node.setAttribute(k, attrs[k]);
                }
            }
        }
        return node;
    }

    function addBaseShapes(svg, shapes, fill, stroke, strokeWidth, lineJoin) {
        var i, s, node;
        for (i = 0; i < shapes.length; i++) {
            s = shapes[i];
            node = el(s.tag, s.attrs);
            node.setAttribute('fill', s.fill !== undefined ? s.fill : fill);
            node.setAttribute('stroke', s.stroke !== undefined ? s.stroke : stroke);
            node.setAttribute('stroke-width', s.sw !== undefined ? s.sw : strokeWidth);
            node.setAttribute('stroke-linecap', 'round');
            node.setAttribute('stroke-linejoin', lineJoin || 'round');
            svg.appendChild(node);
        }
    }

    var pieceCache = {};

    function buildPieceSvg(pieceCode, className) {
        if (!pieceCache[pieceCode]) {
            pieceCache[pieceCode] = buildPieceSvgUncached(pieceCode);
        }
        var clone = pieceCache[pieceCode].cloneNode(true);
        if (className) {
            clone.setAttribute('class', className);
        }
        return clone;
    }

    function buildPieceSvgUncached(pieceCode) {
        var isWhite = (pieceCode & COLOR_MASK) === WHITE;
        var pType = pieceCode & TYPE_MASK;
        var svg = el('svg', {
            viewBox: '0 0 45 45',
            width: '100%',
            height: '100%',
            focusable: 'false'
        });

        var fill = isWhite ? '#FFFFFF' : '#000000';
        var stroke = '#000000';
        var detail = isWhite ? '#000000' : '#FFFFFF';
        var sw = '1.8';

        // For Black pieces, render a subtle white halo outline first so pieces stay sharp over hatched squares
        function renderBody(shapes) {
            if (!isWhite) {
                var halo = [];
                var i, s;
                for (i = 0; i < shapes.length; i++) {
                    s = shapes[i];
                    if (s.halo !== false) {
                        halo.push({
                            tag: s.tag,
                            attrs: s.attrs,
                            fill: '#FFFFFF',
                            stroke: '#FFFFFF',
                            sw: '3.2'
                        });
                    }
                }
                addBaseShapes(svg, halo, '#FFFFFF', '#FFFFFF', '3.2', 'round');
            }
            addBaseShapes(svg, shapes, fill, stroke, sw, 'round');
        }

        if (pType === PAWN) {
            renderBody([
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 22.5,9 C 19.8,9 17.6,11.2 17.6,13.9 C 17.6,15.6 18.5,17.1 19.8,18 C 16.9,19.4 15,22.4 15,25.9 C 15,28.1 16,30.1 17.5,31.5 L 13,37.5 L 32,37.5 L 27.5,31.5 C 29,30.1 30,28.1 30,25.9 C 30,22.4 28.1,19.4 25.2,18 C 26.5,17.1 27.4,15.6 27.4,13.9 C 27.4,11.2 25.2,9 22.5,9 z'
                    }
                },
                {
                    tag: 'path',
                    halo: false,
                    fill: 'none',
                    stroke: detail,
                    sw: '1.3',
                    attrs: { d: 'M 17.5,31.5 L 27.5,31.5' }
                }
            ]);
            if (!isWhite) {
                addBaseShapes(svg, [
                    { tag: 'rect', attrs: { x: '11.5', y: '36.5', width: '22', height: '3.2', rx: '1' }, fill: '#000000', stroke: '#FFFFFF', sw: '1.1' }
                ], '#000000', '#FFFFFF', '1.1', 'round');
            } else {
                addBaseShapes(svg, [
                    { tag: 'rect', attrs: { x: '11.5', y: '36.5', width: '22', height: '3.2', rx: '1' } }
                ], '#FFFFFF', '#000000', '1.8', 'round');
            }
            return svg;
        }

        if (pType === ROOK) {
            renderBody([
                { tag: 'path', attrs: { d: 'M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z' } },
                { tag: 'path', attrs: { d: 'M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z' } },
                { tag: 'path', attrs: { d: 'M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14' } },
                { tag: 'path', attrs: { d: 'M 34,14 L 31,17 L 14,17 L 11,14' } },
                { tag: 'path', attrs: { d: 'M 31,17 L 31,29.5 L 14,29.5 L 14,17' } },
                { tag: 'path', attrs: { d: 'M 31,29.5 L 32.5,32 L 12.5,32 L 14,29.5' } },
                { tag: 'path', attrs: { d: 'M 11,14 L 34,14' } }
            ]);
            if (!isWhite) {
                addBaseShapes(svg, [
                    { tag: 'path', fill: 'none', stroke: '#FFFFFF', sw: '1.2', attrs: { d: 'M 12,35.5 L 33,35.5 M 13,31.5 L 32,31.5 M 14,29.5 L 31,29.5 M 14,16.5 L 31,16.5 M 11,14 L 34,14' } }
                ], 'none', '#FFFFFF', '1.2', 'round');
            }
            return svg;
        }

        if (pType === KNIGHT) {
            renderBody([
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'
                    }
                },
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'
                    }
                },
                {
                    tag: 'circle',
                    halo: false,
                    fill: detail,
                    stroke: detail,
                    sw: '0.8',
                    attrs: { cx: '15', cy: '15.5', r: '1.1' }
                },
                {
                    tag: 'path',
                    halo: false,
                    fill: detail,
                    stroke: detail,
                    sw: '0.8',
                    attrs: { d: 'M 9.5,25.5 A 0.5,0.5 0 1 1 8.5,25.5 A 0.5,0.5 0 1 1 9.5,25.5 z' }
                }
            ]);
            if (!isWhite) {
                addBaseShapes(svg, [
                    { tag: 'path', fill: 'none', stroke: '#FFFFFF', sw: '1.2', attrs: { d: 'M 24.55,10.4 L 24.1,11.85 L 24.6,12 C 27.75,13 30.25,14.49 32.5,18.75 C 34.75,23.01 35.75,29.06 35.25,39 L 35.2,39.5 L 37.45,39.5' } }
                ], 'none', '#FFFFFF', '1.2', 'round');
            }
            addBaseShapes(svg, [
                { tag: 'rect', attrs: { x: '11', y: '36.5', width: '29', height: '3.2', rx: '1' }, fill: fill, stroke: isWhite ? '#000000' : '#FFFFFF', sw: isWhite ? '1.8' : '1.1' }
            ], fill, stroke, sw, 'round');
            return svg;
        }

        if (pType === BISHOP) {
            renderBody([
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.646,38.99 6.677,38.97 6,38 C 7.354,36.06 9,36 9,36 z'
                    }
                },
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z'
                    }
                },
                {
                    tag: 'circle',
                    attrs: { cx: '22.5', cy: '8', r: '2.5' }
                },
                {
                    tag: 'path',
                    halo: false,
                    fill: 'none',
                    stroke: detail,
                    sw: '1.5',
                    attrs: { d: 'M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18' }
                }
            ]);
            return svg;
        }

        if (pType === QUEEN) {
            renderBody([
                { tag: 'circle', attrs: { cx: '6', cy: '12', r: '2.3' } },
                { tag: 'circle', attrs: { cx: '14', cy: '9', r: '2.3' } },
                { tag: 'circle', attrs: { cx: '22.5', cy: '8', r: '2.3' } },
                { tag: 'circle', attrs: { cx: '31', cy: '9', r: '2.3' } },
                { tag: 'circle', attrs: { cx: '39', cy: '12', r: '2.3' } },
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z'
                    }
                },
                {
                    tag: 'path',
                    attrs: {
                        d: 'M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 10.5,36 10.5,36 C 9,37.5 11,38.5 11,38.5 C 17.5,39.5 27.5,39.5 34,38.5 C 34,38.5 35.5,37.5 34,36 C 34,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z'
                    }
                },
                {
                    tag: 'path',
                    halo: false,
                    fill: 'none',
                    stroke: detail,
                    sw: '1.3',
                    attrs: { d: 'M 11.5,30 C 15,29 30,29 33.5,30 M 12,33.5 C 18,32.5 27,32.5 33,33.5 M 11,36 C 17,35 28,35 34,36' }
                }
            ]);
            return svg;
        }

        // KING
        renderBody([
            { tag: 'path', attrs: { d: 'M 22.5,11.63 L 22.5,6' } },
            { tag: 'path', attrs: { d: 'M 20,8 L 25,8' } },
            {
                tag: 'path',
                attrs: {
                    d: 'M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25'
                }
            },
            {
                tag: 'path',
                attrs: {
                    d: 'M 11.5,37 C 17,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 19,16 9.5,13 6.5,19.5 C 3.5,25.5 11.5,29.5 11.5,29.5 L 11.5,37 z'
                }
            },
            {
                tag: 'path',
                halo: false,
                fill: 'none',
                stroke: detail,
                sw: '1.4',
                attrs: { d: 'M 11.5,30 C 17,27 27,27 32.5,30 M 11.5,33.5 C 17,30.5 27,30.5 32.5,33.5 M 11.5,37 C 17,34 27,34 32.5,37' }
            }
        ]);
        return svg;
    }

    function createHatchSvg() {
        var svg = el('svg', {
            viewBox: '0 0 32 32',
            width: '100%',
            height: '100%',
            preserveAspectRatio: 'none',
            focusable: 'false'
        });
        svg.setAttribute('class', 'sq-hatch-svg');
        var coords = [
            [-8, 8, 8, -8],
            [-8, 16, 16, -8],
            [-8, 24, 24, -8],
            [-8, 32, 32, -8],
            [-8, 40, 40, -8],
            [0, 40, 40, 0],
            [8, 40, 40, 8],
            [16, 40, 40, 16],
            [24, 40, 40, 24]
        ];
        var i, c, line;
        for (i = 0; i < coords.length; i++) {
            c = coords[i];
            line = el('line', {
                x1: String(c[0]),
                y1: String(c[1]),
                x2: String(c[2]),
                y2: String(c[3]),
                stroke: '#000000',
                'stroke-width': '1'
            });
            svg.appendChild(line);
        }
        return svg;
    }

    function createQuietDotSvg(onDark) {
        var svg = el('svg', {
            viewBox: '0 0 40 40',
            width: '100%',
            height: '100%',
            focusable: 'false'
        });
        svg.setAttribute('class', 'sq-dot-svg');
        if (onDark) {
            svg.appendChild(el('circle', {
                cx: '20',
                cy: '20',
                r: '7.5',
                fill: '#FFFFFF'
            }));
        }
        svg.appendChild(el('circle', {
            cx: '20',
            cy: '20',
            r: '5.5',
            fill: '#000000'
        }));
        return svg;
    }

    function createCaptureCueSvg() {
        var svg = el('svg', {
            viewBox: '0 0 40 40',
            width: '100%',
            height: '100%',
            focusable: 'false'
        });
        svg.setAttribute('class', 'sq-cap-svg');
        // Bold corner capture triangles (e-ink sharp, never hides piece)
        var corners = [
            '2,2 12,2 2,12',
            '38,2 28,2 38,12',
            '2,38 12,38 2,28',
            '38,38 28,38 38,28'
        ];
        var i;
        for (i = 0; i < corners.length; i++) {
            svg.appendChild(el('polygon', {
                points: corners[i],
                fill: '#000000',
                stroke: '#FFFFFF',
                'stroke-width': '1'
            }));
        }
        return svg;
    }

    root.ChessPieces = {
        buildPieceSvg: buildPieceSvg,
        createHatchSvg: createHatchSvg,
        createQuietDotSvg: createQuietDotSvg,
        createCaptureCueSvg: createCaptureCueSvg
    };
}(this));
