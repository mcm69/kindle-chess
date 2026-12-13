#!/usr/bin/env node
'use strict';

var fs = require('fs');
var path = require('path');
var readline = require('readline');
var spawn = require('child_process').spawn;
var Engine = require('../app/js/engine');

function parseArgs(argv) {
    var out = {
        input: '',
        output: path.join(__dirname, '..', 'app', 'js', 'puzzles-data.js')
    };
    var i;
    for (i = 2; i < argv.length; i++) {
        if (argv[i] === '--input' && argv[i + 1]) {
            out.input = argv[++i];
        } else if (argv[i] === '--output' && argv[i + 1]) {
            out.output = argv[++i];
        }
    }
    return out;
}

var BOOKS = [
    {
        id: 'mate1',
        title: 'Mate in 1',
        desc: 'Find the single checkmating move.',
        quota: 250,
        bands: [
            { min: 400, max: 950, cap: 90 },
            { min: 950, max: 1250, cap: 90 },
            { min: 1250, max: 2200, cap: 70 }
        ],
        isMate: true,
        match: function (themes, moveCount) {
            return moveCount === 2 && themes.indexOf('mateIn1') !== -1;
        }
    },
    {
        id: 'mate2',
        title: 'Mate in 2',
        desc: 'Force checkmate in two moves.',
        quota: 250,
        bands: [
            { min: 400, max: 1150, cap: 85 },
            { min: 1150, max: 1500, cap: 95 },
            { min: 1500, max: 2200, cap: 70 }
        ],
        isMate: true,
        match: function (themes, moveCount) {
            return moveCount === 4 && themes.indexOf('mateIn2') !== -1;
        }
    },
    {
        id: 'mate3',
        title: 'Mate in 3+',
        desc: 'Calculate deeper mating nets.',
        quota: 200,
        bands: [
            { min: 600, max: 1400, cap: 65 },
            { min: 1400, max: 1750, cap: 75 },
            { min: 1750, max: 2300, cap: 60 }
        ],
        isMate: true,
        match: function (themes, moveCount) {
            return (moveCount === 6 || moveCount === 8) &&
                (themes.indexOf('mateIn3') !== -1 || themes.indexOf('mateIn4') !== -1);
        }
    },
    {
        id: 'forks',
        title: 'Forks & Double Attacks',
        desc: 'Attack two targets at once to win material.',
        quota: 275,
        bands: [
            { min: 400, max: 1150, cap: 90 },
            { min: 1150, max: 1550, cap: 105 },
            { min: 1550, max: 2200, cap: 80 }
        ],
        isMate: false,
        match: function (themes, moveCount) {
            return moveCount >= 2 && themes.indexOf('fork') !== -1 && themes.indexOf('mateIn1') === -1;
        }
    },
    {
        id: 'pins',
        title: 'Pins, Skewers & X-Rays',
        desc: 'Exploit aligned pieces and immobilized defenders.',
        quota: 275,
        bands: [
            { min: 400, max: 1200, cap: 90 },
            { min: 1200, max: 1600, cap: 105 },
            { min: 1600, max: 2200, cap: 80 }
        ],
        isMate: false,
        match: function (themes) {
            return themes.indexOf('pin') !== -1 ||
                themes.indexOf('skewer') !== -1 ||
                themes.indexOf('xRayAttack') !== -1;
        }
    },
    {
        id: 'backrank',
        title: 'Back Rank & Smothered',
        desc: 'Punish trapped kings on the edge of the board.',
        quota: 225,
        bands: [
            { min: 400, max: 1150, cap: 75 },
            { min: 1150, max: 1550, cap: 85 },
            { min: 1550, max: 2200, cap: 65 }
        ],
        isMate: true,
        match: function (themes) {
            return themes.indexOf('backRankMate') !== -1 ||
                themes.indexOf('smotheredMate') !== -1 ||
                themes.indexOf('arabianMate') !== -1 ||
                themes.indexOf('anastasiaMate') !== -1;
        }
    },
    {
        id: 'sacrifices',
        title: 'Sacrifices & Endgames',
        desc: 'Breakthroughs, deflections, and endgame precision.',
        quota: 275,
        bands: [
            { min: 400, max: 1250, cap: 90 },
            { min: 1250, max: 1650, cap: 105 },
            { min: 1650, max: 2200, cap: 80 }
        ],
        isMate: false,
        match: function (themes) {
            return themes.indexOf('sacrifice') !== -1 ||
                themes.indexOf('endgame') !== -1 ||
                themes.indexOf('discoveredAttack') !== -1;
        }
    }
];

function initBookState() {
    var i, b, j;
    for (i = 0; i < BOOKS.length; i++) {
        b = BOOKS[i];
        b.items = [];
        b.bandCounts = [];
        for (j = 0; j < b.bands.length; j++) {
            b.bandCounts[j] = 0;
        }
    }
}

function allFull() {
    var i;
    for (i = 0; i < BOOKS.length; i++) {
        if (BOOKS[i].items.length < BOOKS[i].quota) {
            return false;
        }
    }
    return true;
}

function findMatchingBand(book, rating) {
    var i, band;
    for (i = 0; i < book.bands.length; i++) {
        band = book.bands[i];
        if (rating >= band.min && rating < band.max && book.bandCounts[i] < band.cap) {
            return i;
        }
    }
    return -1;
}

function verifyPuzzle(fen, uciMoves, requireMate) {
    var state = Engine.loadFEN(fen);
    if (!state) {
        return false;
    }
    var i, m;
    for (i = 0; i < uciMoves.length; i++) {
        m = Engine.uciToMove(state, uciMoves[i]);
        if (!m) {
            return false;
        }
        Engine.makeMove(state, m);
    }
    if (requireMate) {
        var st = Engine.getGameStatus(state);
        if (!st.over || st.reason !== 'checkmate') {
            return false;
        }
    }
    return true;
}

function main() {
    var args = parseArgs(process.argv);
    if (!args.input) {
        console.error('Usage: node scripts/build-puzzles.js --input <lichess_db_puzzle.csv[.zst]> [--output <path>]');
        process.exit(1);
    }
    if (!fs.existsSync(args.input)) {
        console.error('Input file not found: ' + args.input);
        process.exit(1);
    }

    initBookState();

    var stream;
    var child = null;
    if (args.input.slice(-4) === '.zst') {
        child = spawn('zstd', ['-dc', args.input], { stdio: ['ignore', 'pipe', 'pipe'] });
        stream = child.stdout;
        child.stderr.on('data', function () {
            // Ignore truncated prefix EOF warnings when streaming a byte-range .zst
        });
    } else {
        stream = fs.createReadStream(args.input, { encoding: 'utf8' });
    }

    var rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    var seenFens = Object.create(null);
    var scanned = 0;
    var accepted = 0;
    var stoppedEarly = false;

    rl.on('line', function (line) {
        if (stoppedEarly) {
            return;
        }
        scanned++;
        if (scanned === 1 && line.indexOf('PuzzleId,') === 0) {
            return;
        }
        var cols = line.split(',');
        if (cols.length < 8) {
            return;
        }

        var fen = cols[1];
        var movesStr = cols[2];
        var rating = parseInt(cols[3], 10);
        var rd = parseInt(cols[4], 10);
        var popularity = parseInt(cols[5], 10);
        var nbPlays = parseInt(cols[6], 10);
        var themesStr = cols[7];

        if (isNaN(rating) || rating < 450 || rating > 2200) { return; }
        if (isNaN(rd) || rd > 95) { return; }
        if (isNaN(popularity) || popularity < 80) { return; }
        if (isNaN(nbPlays) || nbPlays < 250) { return; }
        if (seenFens[fen]) { return; }

        var uciMoves = movesStr.split(' ');
        if (uciMoves.length < 2 || uciMoves.length > 8 || (uciMoves.length % 2) !== 0) {
            return;
        }

        var themes = themesStr.split(' ');
        var i, book, bandIdx;
        for (i = 0; i < BOOKS.length; i++) {
            book = BOOKS[i];
            if (book.items.length >= book.quota) {
                continue;
            }
            if (!book.match(themes, uciMoves.length)) {
                continue;
            }
            bandIdx = findMatchingBand(book, rating);
            if (bandIdx === -1) {
                continue;
            }
            if (!verifyPuzzle(fen, uciMoves, book.isMate)) {
                return;
            }
            seenFens[fen] = true;
            book.bandCounts[bandIdx]++;
            book.items.push([fen, movesStr, rating]);
            accepted++;
            break;
        }

        if (allFull()) {
            stoppedEarly = true;
            rl.close();
            if (child) {
                child.kill('SIGTERM');
            }
        }
    });

    rl.on('close', function () {
        var outBooks = [];
        var i, book;
        for (i = 0; i < BOOKS.length; i++) {
            book = BOOKS[i];
            book.items.sort(function (a, b) {
                return a[2] - b[2];
            });
            console.log('  Book ' + book.id + ': ' + book.items.length + ' / ' + book.quota +
                ' (bands: ' + book.bandCounts.join('/') + ')');
            outBooks.push({
                id: book.id,
                title: book.title,
                desc: book.desc,
                items: book.items
            });
        }

        var lines = [];
        lines.push('(function (root) {');
        lines.push("    'use strict';");
        lines.push('');
        lines.push('    // Curated offline puzzles from Lichess Open Puzzle Database (CC0 Public Domain)');
        lines.push('    var ChessPuzzlesData = {');
        lines.push('        books: [');

        var j, item;
        for (i = 0; i < outBooks.length; i++) {
            book = outBooks[i];
            lines.push('            {');
            lines.push('                id: ' + JSON.stringify(book.id) + ',');
            lines.push('                title: ' + JSON.stringify(book.title) + ',');
            lines.push('                desc: ' + JSON.stringify(book.desc) + ',');
            lines.push('                items: [');
            for (j = 0; j < book.items.length; j++) {
                item = book.items[j];
                lines.push('                    ' + JSON.stringify(item) + (j < book.items.length - 1 ? ',' : ''));
            }
            lines.push('                ]');
            lines.push('            }' + (i < outBooks.length - 1 ? ',' : ''));
        }

        lines.push('        ]');
        lines.push('    };');
        lines.push('');
        lines.push("    if (typeof module !== 'undefined' && module.exports) {");
        lines.push('        module.exports = ChessPuzzlesData;');
        lines.push('    }');
        lines.push('    root.ChessPuzzlesData = ChessPuzzlesData;');
        lines.push('}(this));');
        lines.push('');

        fs.writeFileSync(args.output, lines.join('\n'), 'utf8');
        var stat = fs.statSync(args.output);
        console.log('Scanned ' + scanned + ' rows, accepted ' + accepted + ' puzzles -> ' +
            args.output + ' (' + Math.round(stat.size / 1024) + ' KB)');
    });
}

main();
