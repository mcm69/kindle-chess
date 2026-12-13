(function (root) {
    'use strict';

    var KEYS = {
        SETTINGS: 'kindle_chess_v1_settings',
        GAME: 'kindle_chess_v1_game',
        STATS: 'kindle_chess_v1_stats',
        PUZZLES: 'kindle_chess_v1_puzzles'
    };

    var memoryStore = {};
    var saveTimer = null;
    var pendingSaveFn = null;

    function getBackingStore() {
        try {
            if (typeof root !== 'undefined' && root.localStorage) {
                var testKey = '__kc_test__';
                root.localStorage.setItem(testKey, '1');
                root.localStorage.removeItem(testKey);
                return root.localStorage;
            }
        } catch (e) {
            // Fall back to in-memory storage
        }
        return null;
    }

    function readRaw(key) {
        var store = getBackingStore();
        if (store) {
            try {
                return store.getItem(key);
            } catch (e) {
                return null;
            }
        }
        return memoryStore.hasOwnProperty(key) ? memoryStore[key] : null;
    }

    function writeRaw(key, val) {
        var store = getBackingStore();
        if (store) {
            try {
                store.setItem(key, val);
                return true;
            } catch (e) {
                memoryStore[key] = val;
                return false;
            }
        }
        memoryStore[key] = val;
        return true;
    }

    function defaultSettings() {
        return {
            pureBw: false,
            alwaysHatch: false,
            showDots: true,
            dragEnabled: true,
            showCoords: true,
            aiColor: 'white',
            aiLevel: 2
        };
    }

    function loadSettings() {
        var defs = defaultSettings();
        var raw = readRaw(KEYS.SETTINGS);
        if (!raw) { return defs; }
        try {
            var p = JSON.parse(raw);
            if (!p) { return defs; }
            return {
                pureBw: !!p.pureBw,
                alwaysHatch: !!p.alwaysHatch,
                showDots: (p.showDots === false) ? false : true,
                dragEnabled: (p.dragEnabled === false) ? false : true,
                showCoords: (p.showCoords === false) ? false : true,
                aiColor: (p.aiColor === 'black' || p.aiColor === 'random') ? p.aiColor : 'white',
                aiLevel: (p.aiLevel >= 1 && p.aiLevel <= 4) ? p.aiLevel : 2
            };
        } catch (e) {
            return defs;
        }
    }

    function saveSettings(settings) {
        var clean = {
            pureBw: !!(settings && settings.pureBw),
            alwaysHatch: !!(settings && settings.alwaysHatch),
            showDots: (settings && settings.showDots === false) ? false : true,
            dragEnabled: (settings && settings.dragEnabled === false) ? false : true,
            showCoords: (settings && settings.showCoords === false) ? false : true,
            aiColor: (settings && (settings.aiColor === 'black' || settings.aiColor === 'random')) ? settings.aiColor : 'white',
            aiLevel: (settings && settings.aiLevel >= 1 && settings.aiLevel <= 4) ? settings.aiLevel : 2
        };
        writeRaw(KEYS.SETTINGS, JSON.stringify(clean));
        return clean;
    }

    function defaultStats() {
        return {
            1: { wins: 0, draws: 0, losses: 0 },
            2: { wins: 0, draws: 0, losses: 0 },
            3: { wins: 0, draws: 0, losses: 0 },
            4: { wins: 0, draws: 0, losses: 0 }
        };
    }

    function loadStats() {
        var defs = defaultStats();
        var raw = readRaw(KEYS.STATS);
        if (!raw) { return defs; }
        try {
            var p = JSON.parse(raw);
            if (!p) { return defs; }
            var lvl;
            for (lvl = 1; lvl <= 4; lvl++) {
                if (p[lvl]) {
                    defs[lvl] = {
                        wins: p[lvl].wins || 0,
                        draws: p[lvl].draws || 0,
                        losses: p[lvl].losses || 0
                    };
                }
            }
            return defs;
        } catch (e) {
            return defs;
        }
    }

    function saveStats(stats) {
        writeRaw(KEYS.STATS, JSON.stringify(stats || defaultStats()));
    }

    function loadGame() {
        var raw = readRaw(KEYS.GAME);
        if (!raw) { return null; }
        try {
            var p = JSON.parse(raw);
            if (!p || !p.mode) { return null; }
            return p;
        } catch (e) {
            return null;
        }
    }

    function saveGame(gameState) {
        if (!gameState) {
            writeRaw(KEYS.GAME, '');
            return;
        }
        writeRaw(KEYS.GAME, JSON.stringify(gameState));
    }

    function defaultPuzzles() {
        return {
            activeBookId: 'mate1',
            activeIndex: 0,
            streak: 0,
            bestStreak: 0,
            solved: {},
            attempted: {}
        };
    }

    function loadPuzzles() {
        var defs = defaultPuzzles();
        var raw = readRaw(KEYS.PUZZLES);
        if (!raw) { return defs; }
        try {
            var p = JSON.parse(raw);
            if (!p) { return defs; }
            return {
                activeBookId: p.activeBookId || 'mate1',
                activeIndex: (typeof p.activeIndex === 'number' && p.activeIndex >= 0) ? p.activeIndex : 0,
                streak: p.streak || 0,
                bestStreak: p.bestStreak || 0,
                solved: p.solved || {},
                attempted: p.attempted || {}
            };
        } catch (e) {
            return defs;
        }
    }

    function savePuzzles(puzzleState) {
        writeRaw(KEYS.PUZZLES, JSON.stringify(puzzleState || defaultPuzzles()));
    }

    function scheduleSave(fn) {
        pendingSaveFn = fn;
        if (saveTimer) {
            clearTimeout(saveTimer);
        }
        saveTimer = setTimeout(function () {
            saveTimer = null;
            var run = pendingSaveFn;
            pendingSaveFn = null;
            if (run) {
                run();
            }
        }, 80);
    }

    function flush() {
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        var run = pendingSaveFn;
        pendingSaveFn = null;
        if (run) {
            run();
        }
    }

    function resetAllData() {
        saveStats(defaultStats());
        savePuzzles(defaultPuzzles());
        saveGame(null);
    }

    var ChessStorage = {
        loadSettings: loadSettings,
        saveSettings: saveSettings,
        defaultStats: defaultStats,
        loadStats: loadStats,
        saveStats: saveStats,
        loadGame: loadGame,
        saveGame: saveGame,
        defaultPuzzles: defaultPuzzles,
        loadPuzzles: loadPuzzles,
        savePuzzles: savePuzzles,
        scheduleSave: scheduleSave,
        flush: flush,
        resetAllData: resetAllData
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ChessStorage;
    }
    root.ChessStorage = ChessStorage;
}(this));
