'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var appDir = path.join(__dirname, '..', 'app');
var jsDir = path.join(appDir, 'js');
var passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log('  PASS: ' + name);
}

// Strip single-line and block comments for JS token checks
function stripComments(src) {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

console.log('Running WebKit/534 compatibility tests...');

test('All app/js/*.js files parse cleanly and obey strict ES5-only rules', function () {
    var files = fs.readdirSync(jsDir).filter(function (f) { return f.slice(-3) === '.js'; });
    assert.ok(files.length >= 11, 'Expected at least 11 JS files');

    var forbidden = [
        { name: 'let keyword', re: /\blet\s+[a-zA-Z_$]/ },
        { name: 'const keyword', re: /\bconst\s+[a-zA-Z_$]/ },
        { name: 'class keyword', re: /\bclass\s+[a-zA-Z_$]/ },
        { name: 'arrow function', re: /=>/ },
        { name: 'template literal', re: /`/ },
        { name: 'Array/String.includes', re: /\.includes\s*\(/ },
        { name: 'Array.find', re: /\.find\s*\(/ },
        { name: 'Object.assign', re: /Object\.assign\s*\(/ },
        { name: 'Object.entries', re: /Object\.entries\s*\(/ },
        { name: 'Promise', re: /\bPromise\b/ },
        { name: 'async/await', re: /\b(async|await)\s+/ },
        { name: 'innerHTML with <svg', re: /innerHTML\s*=.*<svg/i }
    ];

    var i, j, file, src, clean, rule;
    for (i = 0; i < files.length; i++) {
        file = files[i];
        src = fs.readFileSync(path.join(jsDir, file), 'utf8');
        assert.ok(src.indexOf("'use strict';") !== -1, file + ' missing use strict');
        // Verify syntax compiles
        new vm.Script(src, { filename: file });

        clean = stripComments(src);
        for (j = 0; j < forbidden.length; j++) {
            rule = forbidden[j];
            assert.strictEqual(
                rule.re.test(clean),
                false,
                'Forbidden ES6+/DOM pattern (' + rule.name + ') found in ' + file
            );
        }

        // Strict ES5 forbids named function declarations inside non-function blocks (e.g. try/if/for)
        var lines = clean.split('\n');
        var ln;
        for (ln = 0; ln < lines.length; ln++) {
            assert.strictEqual(
                /^\s{12,}function\s+[a-zA-Z_$][a-zA-Z0-9_$]*\s*\(/.test(lines[ln]),
                false,
                'Block-scoped function declaration at ' + file + ':' + (ln + 1)
            );
        }
    }
    console.log('    (Verified ' + files.length + ' JS files)');
});

test('app/css/style.css has zero Flexbox, Grid, transitions, or animations', function () {
    var css = fs.readFileSync(path.join(appDir, 'css', 'style.css'), 'utf8');
    var clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
    var forbiddenCss = [
        { name: 'flex', re: /\bflex\b/i },
        { name: '-webkit-flex', re: /-webkit-flex/i },
        { name: 'display: grid', re: /display\s*:\s*grid/i },
        { name: 'transition', re: /\btransition\s*:/i },
        { name: 'animation', re: /\banimation\s*:/i },
        { name: '@keyframes', re: /@keyframes/i }
    ];
    var i, rule;
    for (i = 0; i < forbiddenCss.length; i++) {
        rule = forbiddenCss[i];
        assert.strictEqual(
            rule.re.test(clean),
            false,
            'Forbidden CSS (' + rule.name + ') found in style.css'
        );
    }
    assert.ok(clean.indexOf('min-width: 900px') !== -1, 'Missing Paperwhite CSS tier');
    assert.ok(clean.indexOf('min-width: 1500px') !== -1, 'Missing Scribe CSS tier');
});

test('app/index.html has viewport meta, zero canvas, and ordered scripts', function () {
    var html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
    assert.ok(html.indexOf('name="viewport"') !== -1);
    assert.strictEqual(/<canvas\b/i.test(html), false, 'Unexpected <canvas> in index.html');

    var expectedScripts = [
        'js/kindle.js',
        'js/engine.js',
        'js/openings.js',
        'js/ai.js',
        'js/puzzles-data.js',
        'js/puzzles.js',
        'js/pieces.js',
        'js/renderer.js',
        'js/input.js',
        'js/storage.js',
        'js/app.js'
    ];
    var prevPos = -1;
    var i, pos;
    for (i = 0; i < expectedScripts.length; i++) {
        pos = html.indexOf('src="' + expectedScripts[i] + '"');
        assert.ok(pos > prevPos, 'Script order invalid for ' + expectedScripts[i]);
        prevPos = pos;
    }
});

console.log('All ' + passed + ' compatibility tests passed!');
