# Kindle Scribe & Paperwhite Chess & Tactics

A 100% offline, standalone **Mesquite WAF** (`org.homebrew.chess`) chess and tactics application engineered for jailbroken **Kindle Scribe** (`1860×2480`, 300 PPI) and **Kindle Paperwhite** (PW4 `1072×1448`, PW5 `1236×1648`), launched from your Kindle Library or KUAL.

## Features

- **Three Complete Modes:**
  - **Play vs. AI:** Choose White, Black, or Random across 4 difficulty tiers:
    - **Easy (~400–500 Elo):** Depth 1 without quiescence or opening book, softmax sampling with occasional human-like oversights, and comeback softening when ahead — great for kids and beginners.
    - **Casual (~850–950 Elo):** Depth 2 + quiescence + shallow opening book + light softmax variance.
    - **Club (~1450 Elo):** Iterative deepening up to `900ms` + opening book.
    - **Strong (~1700+ Elo):** Time-sliced iterative deepening up to `2000ms` + transposition table + PeSTO evaluation + opening book.
  - **Pass & Play:** Local 2-player tabletop mode with manual **Flip**, single-ply **Undo**, **Hint**, and Draw/Resign support.
  - **Tactics Puzzles (1,750 Offline Puzzles):** Curated from the **Lichess Open Puzzle Database (CC0)** across 7 themed books (*Mate in 1*, *Mate in 2*, *Mate in 3+*, *Forks & Double Attacks*, *Pins, Skewers & X-Rays*, *Back Rank & Smothered*, *Sacrifices & Endgames*), sorted Easy → Hard with blunder setup highlight, 2-stage hints, Solution replay, and streak/bitset progress tracking.
- **E-Ink Native Architecture (`WebKit/534`):**
  - Strict ES5-only JavaScript (`var`, `function`, IIFEs), zero Flexbox/Grid, zero CSS transitions or animations.
  - Persistent 64-square DOM with cached Staunton SVGs (`createElementNS`) and diff-only updates so taps and moves minimize e-ink screen invalidation.
  - Optional **Fast Pure B&W Mode** (zero gray fills) and **45° Diagonal Book Hatch** dark squares for crisp contrast without grays.
  - Tap-to-select/move + coalesced drag-and-drop (`#drag-ghost`), pawn promotion modal, **Moves & Export** modal (interactive step-through review + FEN/PGN), manual **Refresh** anti-ghosting flash, deferred `localStorage` auto-save, and a built-in **Performance Log** in Settings.

---

## Local Development & Testing

### 1. Run the Automated Test Suite
```sh
node tests/test-engine.js
node tests/test-ai.js
node tests/test-puzzles.js
node tests/test-compat.js
```

### 2. Preview in Desktop Browser
Start a static server from the repository root:
```sh
python3 -m http.server 8765
```
Then open:
- **Scribe & Paperwhite Preview Frame:** `http://localhost:8765/dev/preview.html`
- **Direct App:** `http://localhost:8765/app/index.html`

### 3. Rebuilding the Puzzle Pack (Optional)
`app/js/puzzles-data.js` is already generated and committed. To regenerate from a Lichess CC0 CSV/ZST dump (requires `zstd` for `.csv.zst`):
```sh
node scripts/build-puzzles.js --input /path/to/lichess_db_puzzle.csv.zst --output app/js/puzzles-data.js
```

---

## Installing on Kindle

### Prerequisites
- Jailbroken Kindle Scribe or Paperwhite with scriptlet support (`SH_Integration` / WinterBreak hotfix) and SSH access (e.g., via KOReader SSH or USBNetworking).

### Install via SSH
1. Copy `app/` and `kindle/` onto the Kindle (for example `/mnt/us/tmp/kindle-chess/`):
   ```sh
   scp -O -P 2222 -r app kindle root@<KINDLE_IP>:/mnt/us/tmp/kindle-chess/
   ```
2. Run the installer on the Kindle:
   ```sh
   sh /mnt/us/tmp/kindle-chess/kindle/install.sh
   ```
   This will:
   - Copy `app/` to `/var/local/mesquite/chess`
   - Register `org.homebrew.chess` in `/var/local/appreg.db` (`supportedOrientation='U'`)
   - Install `/mnt/us/documents/Chess.sh` so **Chess** appears in your Kindle Library
   - Add a **KUAL** menu entry if `/mnt/us/extensions` exists

3. Launch **Chess** from your Kindle Library (or KUAL).

### Uninstall
```sh
sh /mnt/us/tmp/kindle-chess/kindle/uninstall.sh
```

---

## Troubleshooting on Device
- **Verify `appreg.db` registration:**
  ```sh
  sqlite3 /var/local/appreg.db "SELECT name, value FROM properties WHERE handlerId='org.homebrew.chess';"
  ```
- **Manual launch over SSH:**
  ```sh
  lipc-set-prop com.lab126.appmgrd start app://org.homebrew.chess
  ```
- **E-ink ghosting:** Tap **Refresh** in the bottom bar, or switch to **Fast Pure B&W Mode** in **Settings**.

---

## Attribution & License
- Tactics puzzles curated from the [Lichess Open Puzzle Database](https://database.lichess.org/) (CC0 1.0 Public Domain).
- Released under the [MIT License](LICENSE).
