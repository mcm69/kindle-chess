# Kindle Chess & Tactics — Technical & Product Specification

**Version:** 1.0  
**App ID:** `org.homebrew.chess`  
**Display Name:** `Chess`  
**Target Platform:** Jailbroken Kindle Scribe (`1860×2480`, FW `5.20.1.0.2`), Kindle Paperwhite 4 (`1072×1448`), Kindle Paperwhite 5 (`1236×1648`) via **Mesquite WAF (`WebKit/534`)**

---

## 1. Overview & Goals

**Kindle Chess** is a 100% offline, zero-dependency chess and tactics application engineered specifically for monochrome e-ink Kindle hardware running Mesquite Web Application Framework (`WebKit/534`). It combines a fast, non-blocking ES5 chess engine with a curated offline Lichess CC0 tactics library and a crisp book-diagram aesthetic.

### Core Pillars
1. **E-Ink Native Rendering:** Persistent 64-square DOM + inline SVG (`createElementNS`) with diff-only updates so a normal move refreshes only 2–4 squares instead of the full display.
2. **Freeze-Free Performance:** Chunked, time-sliced AI search (`setTimeout` yields) ensures `winmgr` never triggers `UI FREEZE DETECTED`, even at the 2-second "Strong" difficulty ceiling.
3. **Three Complete Modes in v1:** **Play vs. AI**, **Pass & Play**, and **Tactics Puzzles** (~1,750 curated Lichess CC0 puzzles across 7 books).
4. **Book-Diagram Readability:** Classic Staunton monochrome SVGs, light gray (`#E2E2E2`) dark squares in Normal mode, automatic 45° diagonal hatch SVG dark squares in **Pure B&W Mode** (or optional always-on Book Hatch), and geometric monochrome move/status indicators.
5. **Offline & Self-Contained:** Zero external runtime assets, zero network calls, zero build step required for the app bundle itself, and full Node-based automated verification.

---

## 2. Kindle Mesquite (`WebKit/534`) Technical Constraints

All application code under `app/` **must** obey the hardware constraints established in [NOTES.md](file:///Users/user/dev/kindle-chess/NOTES.md) and proven in `../kindle-solitaire`:

### 2.1 Strict ES5-Only JavaScript
- Every JS file uses `'use strict';` inside an IIFE `(function (root) { ... }(this));` (with `typeof module !== 'undefined' && module.exports` dual-export for pure logic modules tested in Node).
- **Allowed:** `var`, `function`, `for` loops, `indexOf`, `slice`, `JSON.parse`/`JSON.stringify`, typed arrays (`Int32Array`, `Uint8Array` only if guarded, though plain `Array` is safe everywhere in WebKit 534).
- **Forbidden:** `let`, `const`, `class`, arrow functions `=>`, template literals `` `...` ``, destructuring, spread/rest `...`, default parameters, `Promise`, `async`/`await`, `Map`/`Set`, `Array.prototype.includes`, `Array.prototype.find`, `Object.assign`, `Object.entries`.

### 2.2 CSS & Layout Rules (`WebKit/534`)
- **Zero Flexbox & Grid:** Never use `display: flex`, `-webkit-flex`, or `display: grid`. Use `position: absolute`, `display: table` / `table-cell`, and `inline-block`.
- **Zero CSS Transitions or Animations:** No `transition`, `animation`, or `@keyframes`. All state changes are immediate and crisp for e-ink.
- **No Full-Screen `<canvas>`:** Mesquite invalidates the entire `<canvas>` bounding box in X11/`winmgr` on every draw, causing full-screen flashing and `2×` backing-scale crop issues. Use persistent `<div>` elements + inline SVG only.
- **Safe SVG Construction:** Always create SVG elements via `document.createElementNS('http://www.w3.org/2000/svg', tag)`. Never inject `<svg>` markup through `innerHTML`.
- **Diff-Only Square Updates:** Each of the 64 board squares holds persistent child layers (background/hatch, highlight frame, piece container, move-hint overlay). During render, compare a serialized per-square render signature (`pieceCode|sqState|hintType`) and mutate DOM attributes/nodes **only** for squares whose signature changed.

### 2.3 Responsive Tiers (`dpr = 1`)
Viewport `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />` with three CSS breakpoint tiers matching `../kindle-solitaire`:
- **Tier 1 — Desktop / Preview:** `< 900px` (with compact sub-tier `@media screen and (max-width: 610px)` for `465×620` / `558×744` browser previews).
- **Tier 2 — Kindle Paperwhite 4 / 5:** `min-width: 900px and max-width: 1499px` (`1072×1448`, `1236×1648`).
- **Tier 3 — Kindle Scribe Native:** `min-width: 1500px` (`1860×2480` at `dpr = 1`).

### 2.4 Coalesced Input & Drag-and-Drop
- Attach `touchstart`, `touchmove`, `touchend`, `touchcancel` plus mouse fallback (`mousedown`, `mousemove`, `mouseup`), deduplicating synthetic mouse events within `500ms` of `touchend` (`TOUCH_MOUSE_DEDUPE_MS = 500`).
- **Dynamic Drag Threshold:** `Math.max(14, Math.round(squareSize * 0.18))` (~18% of square width) so finger/stylus taps never trigger accidental drags.
- **No Synchronous `touchmove` Repaints:** Never move board pieces or mutate squares inside `touchmove`. Coalesce drag coordinates with a `setTimeout(..., 110)` timer that updates only a lightweight fixed/absolute `#drag-ghost` containing the dragged piece SVG.
- **Tap-First + Drag:** Tapping a friendly piece selects it and displays legal destination markers; tapping a legal destination executes the move. Dragging a friendly piece from start square to target square also executes the move on drop.

### 2.5 E-Ink Hygiene & Persistence
- **Deferred `localStorage` Writes:** Schedule state persistence via `setTimeout(..., 80)` after rendering finishes so storage serialization never delays e-ink paint.
- **Synchronous Lifecycle Flush:** Flush pending saves synchronously on `window` `blur`, `pagehide`, `visibilitychange` (when hidden), and before calling `KindleBridge.exitApp()`.
- **Anti-Ghosting Flash Overlay:** Include a dedicated **Refresh** button that triggers a brief full-screen `#000000` → `#FFFFFF` → hidden overlay (`~90ms` black, `~90ms` white) to clear residual e-ink ghosting on demand.
- **Orientation:** Portrait-only (`supportedOrientation='U'` in `appreg.db`).
- **Quota:** `LocalStorageQuota` set to `10485760` (10 MB) in `app/config.xml`.

---

## 3. Repository & File Architecture

```text
kindle-chess/
├── NOTES.md                     # Hardware notes from kindle-solitaire
├── SPEC.md                      # This specification
├── app/                         # Deployable Mesquite WAF directory
│   ├── config.xml               # Mesquite widget manifest (org.homebrew.chess)
│   ├── index.html               # Portrait layout shell, modals, script tags
│   ├── css/
│   │   └── style.css            # 3-tier responsive CSS + Pure B&W + Book Hatch styles
│   └── js/
│       ├── kindle.js            # Mesquite chrome/appmgr bridge (adapted from solitaire)
│       ├── engine.js            # 0x88 chess rules, FEN/SAN/PGN, Zobrist, Perft
│       ├── openings.js          # Compact bundled ECO opening book
│       ├── ai.js                # Non-blocking chunked alpha-beta + quiescence AI
│       ├── puzzles-data.js      # Generated CC0 Lichess puzzle pack (~1,750 puzzles)
│       ├── puzzles.js           # Puzzle progression, validation, hint & book manager
│       ├── pieces.js            # Monochrome Staunton SVG builders (createElementNS)
│       ├── renderer.js          # Persistent 64-square DOM + diff renderer + drag ghost
│       ├── input.js             # Coalesced touch/stylus/mouse tap & drag controller
│       ├── storage.js           # Deferred localStorage persistence & puzzle bitsets
│       └── app.js               # App controller, modals, game loops, lifecycle hooks
├── scripts/
│   └── build-puzzles.js         # Node pipeline to curate & verify Lichess CC0 puzzles
├── tests/
│   ├── test-engine.js           # Perft (1..4) + FIDE rule & SAN/FEN/PGN edge cases
│   ├── test-ai.js               # Tactical search tests, time bounds, cancellation
│   ├── test-puzzles.js          # Validates every puzzle in puzzles-data.js via engine.js
│   └── test-compat.js           # Static linter enforcing ES5-only & zero-Flexbox CSS
├── dev/
│   └── preview.html             # Desktop Scribe/Paperwhite preview frame (grayscale toggle)
└── kindle/
    ├── Chess.sh                 # Library launch scriptlet (lipc-set-prop)
    ├── install.sh               # Installs WAF to /var/local/mesquite/chess & appreg.db
    └── uninstall.sh             # Clean removal from device
```

---

## 4. Game Modes & User Flows

### 4.1 Mode 1: Play vs. AI
- **Setup (New Game Modal):**
  - Choose side: **White**, **Black**, or **Random**.
  - Choose difficulty tier:
    1. **Beginner (~800):** Depth 1–2, shallow quiescence, intentional occasional inaccuracy (~120ms max).
    2. **Casual (~1150):** Depth 3 + quiescence, minor randomness among near-equal top moves (~350ms max).
    3. **Intermediate (~1450):** Iterative deepening up to depth 4–5 + full quiescence + opening book (~900ms max).
    4. **Strong (~1700+):** Iterative deepening + killer/TT/PeSTO eval + opening book, **2,000ms (2s)** max think time.
- **Gameplay Flow:**
  - If user plays Black, AI moves immediately after game start (or plays an opening book move after a brief `120ms` yield).
  - While AI is searching, player strip shows `"Thinking..."` (`AI` status badge) and board input is locked (tap triggers subtle toast or is ignored; **Undo** / **New** buttons cancel the active search cleanly).
  - **Undo:** Takes back the last full move pair (AI reply + user's last move) so it returns to the user's turn. If AI is currently thinking, cancels search and reverts user's move.
  - **Hint:** Runs a short asynchronous search (`<= 500ms`) from the current position (or consults opening book) and highlights the recommended move (`from` + `to` squares) until the user makes a move or taps elsewhere.
  - **Game End:** Automatic detection of Checkmate, Stalemate, 3-Fold Repetition, 50-Move Rule, and Insufficient Material. **Resign** and **Offer Draw** (AI accepts if evaluation is near equal or worse for AI) available inside the Game Menu / New modal. Game Over modal displays result, termination reason, move count, and quick **Rematch** / **Review Board** / **New Game** actions.

### 4.2 Mode 2: Pass & Play
- **Setup:** Starts a standard game from initial position with White at the bottom (or flipped manually via **Flip**).
- **Orientation:** **No auto-flip** between turns, keeping e-ink refreshes localized to the moved squares. Users can tap **Flip** in the bottom bar whenever desired.
- **Controls:**
  - **Undo:** Reverts a single ply (last move played).
  - **Hint:** Optional toggle/button available on request (short 500ms engine suggestion for current side to move).
  - **Draw / Resign:** Available in the Menu modal (Pass & Play allows claiming/agreeing to a draw at any time).

### 4.3 Mode 3: Tactics Puzzles (Lichess CC0)
- **7 Curated Books (~1,750 puzzles total, ~250 per book, sorted Easy → Hard by Glicko rating):**
  1. **Mate in 1** (~250 puzzles, ratings ~600–1400)
  2. **Mate in 2** (~250 puzzles, ratings ~800–1800)
  3. **Mate in 3+** (~200 puzzles, ratings ~1100–2000)
  4. **Forks & Double Attacks** (~275 puzzles)
  5. **Pins, Skewers & X-Rays** (~275 puzzles)
  6. **Back Rank & Smothered Mates** (~225 puzzles)
  7. **Sacrifices & Endgames** (~275 puzzles)
- **Puzzle Lifecycle:**
  1. **Load:** Board resets to the puzzle's starting FEN and auto-orients so the **solver's side** is at the bottom.
  2. **Opponent Setup Move:** Lichess puzzles store the position *before* the opponent's blunder (`uciLine[0]`). On load, the engine applies `uciLine[0]` immediately and highlights its `from`/`to` squares as the **Last Move**, showing `"White to move"` / `"Black to move"` + puzzle rating in the HUD/strip.
  3. **Solver Turn:**
     - **Correct Move:** Matches `uciLine[idx]` **OR** delivers immediate checkmate on the final ply (handles rare alternate mate-in-1 variations cleanly). If more plies remain in the line, the opponent's forced reply (`uciLine[idx+1]`) is played automatically after `180ms` so the solver sees their move first, then the reply.
     - **Wrong Move:** Shows a brief toast (`"Not the best move — try again"`), marks the puzzle as attempted without clean first-try bonus, and reverts the position to before the wrong move so the solver can keep trying.
  4. **2-Stage Hint:**
     - 1st tap on **Hint**: Highlights the piece (`from` square) that should move.
     - 2nd tap on **Hint**: Highlights both `from` and `to` squares of the solution move.
  5. **Show Solution / Next:** Inside the puzzle strip or Menu, **Solution** steps through the remaining winning moves; **Next** loads the next puzzle (or **Next Unsolved**).
- **Puzzle Books Browser Modal:** Lists all 7 books with progress (`Solved / Total`), current streak, and a paginated/filterable puzzle grid (`All` / `Unsolved`) showing puzzle `#`, rating, and status (`✓` solved, `•` failed/tried, blank unsolved).

---

## 5. Chess Engine (`engine.js`) & Opening Book (`openings.js`)

### 5.1 Board Representation (`0x88` Mailbox)
- `board`: `Array(128)` where valid squares satisfy `(sq & 0x88) === 0`.
  - Square index: `sq = (rank * 16) + file`, with `rank` `0..7` (`8` at `0`, `1` at `7`, matching standard FEN top-down order so `a8 = 0x00`, `h1 = 0x77`), `file` `0..7` (`a..h`).
- Piece encoding (integer bitmask, `0` = empty):
  - Color bit: `WHITE = 8`, `BLACK = 16` (`COLOR_MASK = 24`).
  - Type bits (`1..6`): `PAWN = 1`, `KNIGHT = 2`, `BISHOP = 3`, `ROOK = 4`, `QUEEN = 5`, `KING = 6` (`TYPE_MASK = 7`).
  - Example: White Queen = `8 | 5 = 13`; Black Knight = `16 | 2 = 18`.
- State fields: `turn` (`8` or `16`), `castling` (4-bit mask: `WK=1, WQ=2, BK=4, BQ=8`), `epSquare` (`-1` or `0x88` square), `halfmoveClock`, `fullmoveNumber`, `kings` (`{ 8: sq, 16: sq }`), `hashHi`, `hashLo` (dual 32-bit Zobrist hash), `history` (undo stack + position hash counts).

### 5.2 Packed 32-Bit Move Representation
To avoid object allocation churn during search in WebKit 534, internal moves are packed into 32-bit signed integers:
- Bits `0..6`: `from` (`0..127`)
- Bits `7..13`: `to` (`0..127`)
- Bits `14..16`: `promo` piece type (`0` or `2..5`)
- Bits `17..20`: `captured` piece code (or `0`)
- Bits `21..24`: `flags` (`FLAG_NORMAL=0`, `FLAG_EP=1`, `FLAG_CASTLE_K=2`, `FLAG_CASTLE_Q=3`, `FLAG_PAWN_TWO=4`)

### 5.3 Rules & Verification
- **Full FIDE Rules:**
  - Castling rights updated when king or rook moves *or* when a rook is captured on its home square.
  - Castling prohibited while in check, through check, or into check.
  - En passant capture legality verified against horizontal discovered check (e.g., `8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -`).
  - Underpromotion (`Q`, `R`, `B`, `N`) fully supported in move gen, search, UCI, SAN, and UI modal.
  - Draw conditions: Stalemate, 50-move rule (`halfmoveClock >= 100`), 3-fold repetition (`hashHi`/`hashLo` occurrence `>= 3`), and insufficient material (`K vs K`, `K+B vs K`, `K+N vs K`, `K+B vs K+B` same-colored bishops).
- **Conversions:**
  - `loadFEN(fen)` / `toFEN()`
  - `moveToUCI(move)` / `uciToMove(uci)`
  - `moveToSAN(state, move)` (with proper file/rank/both disambiguation + `+` / `#` suffixes)
  - `exportPGN(state, meta)` (clean header tags + wrapped movetext)
- **Zobrist Hashing:** Deterministic PRNG (`xorshift32`) generates fixed `hashHi`/`hashLo` tables at startup so repetition detection and transposition table lookups are fast and deterministic across Node and Kindle WebKit.

### 5.4 Opening Book (`openings.js`)
- Compact ES5 lookup keyed by short Zobrist/position signature or opening UCI prefix tree (~150–250 common ECO lines: Italian, Ruy Lopez, Sicilian, French, Caro-Kann, Queen's Gambit, Slav, King's Indian, London, English).
- Weighted random selection among book replies (`Beginner` picks randomly from all book moves; `Intermediate`/`Strong` bias toward higher-weight mainlines) so repeated games stay varied without slowing startup.

---

## 6. Non-Blocking AI Search (`ai.js`)

### 6.1 Time-Sliced Asynchronous Search (`searchAsync`)
To prevent Kindle `winmgr` from flagging `UI FREEZE DETECTED` during the up-to-2000ms search:
- **Chunking Strategy:**
  - Maintain an explicit search job object (`job.cancelled`, `job.totalDeadline`, `job.sliceDeadline`).
  - Depth 1 runs synchronously in the initial slice (`< 5ms`) so `bestMove` is always populated immediately.
  - From Depth 2 onward, iterate over **root moves** in time slices of `SLICE_BUDGET_MS = 42` ms.
  - Inside `negamax` / `quiescence`, check `(nodes & 255) === 0` against `Date.now() >= sliceDeadline` (pause slice) or `Date.now() >= totalDeadline` (stop search).
  - When `sliceDeadline` is reached before a depth finishes, **abort the partial root move cleanly** (using a checkpointed board state or `undoMove` unwind), yield via `setTimeout(stepSearch, 12)` so WebKit paints/handles UI taps, and resume from the next root move on the next tick—or finalize with the last **completed** iterative-deepening depth if `totalDeadline` expires.
  - Yielding at `~42ms` work + `12ms` idle guarantees total uninterrupted JS execution never exceeds ~50ms.

### 6.2 Difficulty Profiles
| Level | Label | Max Time | Max Depth | Opening Book | Personality / Noise |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Beginner** | `120ms` | 2 | Shallow (3 ply) | Random 0–140 cp noise + 20% pick from top 3 moves |
| 2 | **Casual** | `350ms` | 3 | Moderate (6 ply) | Small 0–45 cp noise among close moves |
| 3 | **Intermediate** | `900ms` | 6 (time-capped) | Full book | Deterministic best move |
| 4 | **Strong** | `2000ms` | 10 (time-capped) | Full book | Deterministic best move + full TT/LMR/null-move |

### 6.3 Search & Evaluation Features
- **Alpha-Beta Pruning** with **Principal Variation Search (PVS)** and **Aspiration Windows** (from depth 4+).
- **Quiescence Search** on captures and promotions (plus check evasions at ply 0–1) with delta/SEE-lite pruning to eliminate horizon blunders.
- **Move Ordering:** TT hash move → Promotions → Captures sorted by **MVV-LVA** → Killer moves (2 slots per ply) → History heuristic → Quiet moves.
- **Transposition Table:** Fixed-size preallocated parallel arrays (`TT_SIZE = 32768`, power of 2, ~512 KB RAM total) storing `hashHi`, `hashLo`, `depth`, `flag` (EXACT/LOWER/UPPER), `score`, `bestMove` — zero runtime GC allocation.
- **Evaluation:** Tapered **PeSTO-style** middlegame/endgame piece-square tables interpolated by game phase, plus bishop pair bonus, passed pawn bonus, doubled/isolated pawn penalty, rook on open/semi-open file, and basic king safety (pawn shield).

---

## 7. Puzzle Build Pipeline (`scripts/build-puzzles.js`) & Data Format

### 7.1 Source & Licensing
- **Source:** Lichess Open Puzzle Database (`https://database.lichess.org/lichess_db_puzzle.csv.zst`), published under **CC0 1.0 Public Domain**.
- Notice/attribution noted in README/About modal (`"Tactics puzzles from Lichess Open Database (CC0)"`).

### 7.2 Build Script (`scripts/build-puzzles.js`)
- Runs offline in Node during development (never at runtime on Kindle).
- Streams `lichess_db_puzzle.csv.zst` via `zstd -dc` (or reads a local CSV path passed via CLI flag `--input <path>`), parses CSV rows (`PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,...`), and stops immediately once all 7 book quotas are filled.
- **Quality Filters:**
  - `Popularity >= 80` and `NbPlays >= 250` and `RatingDeviation <= 95` (ensures clean, unambiguous, high-confidence tactics).
  - Exclude overly long sequences (`Moves.split(' ').length <= 8`) so every puzzle stays snappy on e-ink.
  - Validate every single puzzle against `app/js/engine.js` (FEN loads cleanly, every move in `Moves` is legal, final move delivers checkmate for mate books).
  - Distribute across rating bands (e.g., Easy 600–1100, Medium 1100–1500, Hard 1500–2000) and sort ascending by rating inside each book.

### 7.3 Compact Runtime Format (`app/js/puzzles-data.js`)
```js
(function (root) {
    'use strict';
    root.ChessPuzzlesData = {
        books: [
            {
                id: 'mate1',
                title: 'Mate in 1',
                desc: 'Deliver checkmate in a single move.',
                items: [
                    // [fen, spaceSeparatedUciMoves, rating]
                    ['6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', 'g8h8 d1d8', 740]
                ]
            }
            // ... 6 more books (~1,750 puzzles total, ~130 KB file size)
        ]
    };
}(this));
```
- `app/js/puzzles-data.js` will be generated and committed directly into `app/js/` so users deploying to Kindle need nothing beyond `app/`.

---

## 8. UI Layout, Visual System & E-Ink Ergonomics

### 8.1 Portrait Screen Regions (Top to Bottom)
1. **Top HUD Bar (`hud-bar`):**
   - Left: App/Mode badge (`VS AI · STRONG`, `PASS & PLAY`, or `PUZZLE · MATE IN 1`), compact status metric (`Move 14` or `#42 / 250 · ★ 1150`).
   - Right: **New / Mode** button, **Settings** (`⚙`) button, **Exit** button (if `KindleBridge.isKindle()` or desktop close).
2. **Playfield (`playfield`):** Centered vertically and horizontally with fixed-aspect layout calculated by `renderer.js`:
   - **Top Player Strip (Opponent):** Side label (`Black · AI Strong` or `Black`), `"Thinking..."` badge when active, captured piece icons + material advantage (`+3`).
   - **8×8 Chessboard (`board-wrap`):**
     - `boardSize = Math.floor(Math.min(availW, availH) / 8) * 8` — exact multiple of 8 pixels so every square has identical integer dimensions (`sqSize × sqSize`) with zero subpixel blurring on 300 PPI e-ink.
     - Crisp outer border (`2px`–`4px` `#000000`).
     - Rank (`1–8`) and File (`a–h`) coordinate labels placed cleanly in the top-left / bottom-right corner of edge squares (high-contrast monochrome, subtle size so pieces stay uncluttered).
   - **Bottom Player Strip (Bottom Side):** Side label (`White · You`), captured piece icons + material advantage.
   - **Compact Info / SAN Strip (`info-strip`):**
     - In **Game modes**: Shows last 4–6 half-moves in SAN (`12. Nf3 Nc6  13. Bb5 a6`) + tap-to-open **Notation** icon.
     - In **Puzzle mode**: Shows prompt (`"White to move — Find mate in 2"` or `"Correct! ✓"`), rating, and quick **Solution** / **Next** pill when needed.
3. **Bottom Action Bar (`action-bar`, 5 equal `table-cell` buttons):**
   - **Game modes:** `Undo` | `Hint` | `Flip` | `Moves` (opens Notation/PGN/FEN modal) | `Refresh` (e-ink flash).
   - **Puzzle mode:** `Books` | `Hint` | `Retry` | `Solution` / `Next` | `Refresh`.

### 8.2 Visual Language (Normal vs. Pure B&W Mode)
- **Normal Mode:**
  - Light squares: `#FFFFFF`
  - Dark squares: `#E2E2E2` (or optional **Book Hatch** setting)
  - HUD/Bars: `#F4F4F4` surface, `#000000` borders/text
- **Pure B&W Mode (`body.bw-mode`):**
  - Zero gray fills anywhere (`#FFFFFF` and `#000000` only).
  - Dark squares automatically render a crisp **45° diagonal SVG hatch pattern** (`stroke="#000000"`, `stroke-width="1"`, `6–8px` pitch depending on device tier) so Black pieces remain 100% distinct from dark squares without any gray shading.
- **Staunton SVG Pieces (`pieces.js`):**
  - Constructed via `document.createElementNS('http://www.w3.org/2000/svg', ...)` on a normalized `viewBox="0 0 45 45"` (adapted from classic Staunton paths).
  - **White pieces:** `#FFFFFF` fill + thick `#000000` stroke (`1.8`–`2.2` in viewBox units) + crisp interior line details.
  - **Black pieces:** `#000000` fill + thin `#FFFFFF` outer halo stroke (so black pieces stand out cleanly even over diagonal hatch lines!) + `#FFFFFF` interior detail lines (crown bands, knight mane/eye, rook crenellations).
- **Monochrome Square State Cues (Zero Color Reliance):**
  - **Selected square:** Thick inset border (`3–5px` `#000000` inner frame).
  - **Last move (`from` & `to`):** Bold L-shaped corner brackets (`2–3px` `#000000`) or subtle dashed inset box so it never obscures pieces or dots.
  - **Legal quiet destination:** Centered solid black circle (`~26%` of square width; `#FFFFFF` outline on dark/hatched squares).
  - **Legal capture destination:** Bold hollow corner triangles / thick ring around the target piece (`~88%` square width).
  - **King in Check:** High-contrast double-ring / diagonal corner warning badge + `"CHECK"` badge in player strip.
  - **Hint highlight:** Distinct double-dashed thick frame on `from` / `to` squares.

### 8.3 Modals
1. **New Game / Mode Modal:** Switch between **Play vs. AI** (pick color + difficulty), **Pass & Play**, and **Tactics Puzzles** (jump to Books or Continue), plus **Resign** / **Offer Draw** when a game is in progress.
2. **Pawn Promotion Modal:** Large 4-button row (`Queen`, `Rook`, `Bishop`, `Knight`) displaying the moving side's Staunton SVGs for effortless finger/stylus tapping.
3. **Notation & Review Modal:**
   - Scrollable two-column SAN move table (`1. e4  e5`).
   - Tapping any move (or `<` / `>` / `|<` / `>|` buttons) steps the main board into **Review Mode** (read-only inspection of any prior ply, with `"Resume from here"` or `"Return to live"` banner).
   - Toggleable **FEN / PGN** tab with selectable read-only `<textarea>` for easy copy/inspection.
4. **Puzzle Books Modal:** Book list with progress bars (`48 / 250`), streak counter, `"Next Unsolved"` button, and paged puzzle selector grid (`30` per page to keep DOM light on WebKit 534).
5. **Settings Modal:**
   - **Pure B&W Mode** (`ON` / `OFF`)
   - **Dark Squares Style** (`Auto (Gray / Hatch in B&W)` / `Always Book Hatch`)
   - **Legal Move Dots** (`ON` / `OFF`)
   - **Drag & Drop** (`ON` / `Tap Only` — handy if using Scribe stylus purely by tapping)
   - **Coordinates (`a–h`, `1–8`)** (`ON` / `OFF`)
   - **AI Stats & Reset Data** section (W/D/L per difficulty + puzzle progress reset with confirmation).

---

## 9. Persistence (`storage.js`)

All keys namespaced under `kindle_chess_v1_`:
- `kindle_chess_v1_settings`: `{ pureBw, alwaysHatch, showDots, dragEnabled, showCoords, aiColor, aiLevel }`
- `kindle_chess_v1_game`: `{ mode, flipped, aiColor, aiLevel, initialFen, uciMoves, result }` (restores active AI or Pass & Play game cleanly on relaunch)
- `kindle_chess_v1_stats`: Per-AI-level `{ wins, draws, losses }`
- `kindle_chess_v1_puzzles`:
  - `activeBookId`, `activeIndex`, `streak`, `bestStreak`
  - `solved`: per-book hex/base36 bitset string (stores solved status for 2,000+ puzzles in `< 600` bytes total)
  - `attempted`: per-book bitset string for tried-but-not-first-try puzzles

Saves are debounced (`80ms` after render) and flushed synchronously on `blur`, `pagehide`, `visibilitychange`, and `Exit`.

---

## 10. Verification & Testing Strategy

### 10.1 Automated Node Test Suite (`tests/`)
1. **`tests/test-engine.js`:**
   - **Perft validation** against known exact node counts:
     - Starting position (`perft(1..4)`: `20, 400, 8902, 197281`)
     - Kiwipete (`r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -`, `perft(1..3)`: `48, 2039, 97862`)
     - Position 3 (En passant pinned-king & promotions, `perft(1..4)`)
     - Position 4 & 5 (Castling rights loss on rook capture, `perft(1..3)`)
   - Rule tests: 3-fold repetition, 50-move draw, insufficient material matrix, SAN disambiguation (`Rae1`, `R1e1`, `Qa1xb2#`), FEN round-trips, PGN export.
2. **`tests/test-ai.js`:**
   - Finds forced Mate-in-1 and Mate-in-2 positions across levels 2–4.
   - Solves classic tactical motifs (fork, pin, back rank) and avoids obvious blunders.
   - Verifies `searchAsync` respects `maxTimeMs` (including `2000ms` cap on Strong), yields in `< 65ms` slices, and cleanly aborts on `cancel()`.
3. **`tests/test-puzzles.js`:**
   - Loads `app/js/puzzles-data.js`, verifies every book has valid IDs/titles, every FEN parses cleanly, every UCI move in every puzzle is legal, and every Mate-in-N book ends in checkmate on the final move.
4. **`tests/test-compat.js`:**
   - Parses/scans every JS file in `app/js/` to assert **zero ES6+ syntax** (`let`, `const`, `class`, `=>`, template strings, `Array.includes`, `Object.assign`, `Promise`) and scans `app/css/style.css` to assert **zero `flex` / `grid` / `transition` / `animation`** and `innerHTML` with `<svg`.

### 10.2 Desktop Preview & Kindle Hardware Checks
- **`dev/preview.html`:** Adapted from `../kindle-solitaire/dev/preview.html` with viewport presets for **Scribe (`465×620`, `558×744`, `697×930`)** and **Paperwhite (`536×724`)**, plus **E-Ink Grayscale** and **Quick Pure B&W** toggle buttons.
- **On-Device Smoke Checklist:**
  - Install via `kindle/install.sh`, launch from Kindle Library (`Chess.sh`) and KUAL.
  - Verify sharp 300 PPI rendering on `1860×2480`, zero Flexbox clipping, no `UI FREEZE DETECTED` during Strong (2s) AI search, crisp diagonal hatch in Pure B&W mode, clean Refresh flash, and state survival across app exit & relaunch.

---

## 11. Implementation Phases

1. **Phase 1 — Engine & Opening Book (`engine.js`, `openings.js`, `test-engine.js`):** Build `0x88` engine, Zobrist hashing, FEN/SAN/PGN, opening book, and pass full Perft + rules test suite.
2. **Phase 2 — Non-Blocking AI (`ai.js`, `test-ai.js`):** Implement chunked iterative deepening, quiescence, TT, PeSTO evaluation, Hint mode, and pass tactical & timing tests.
3. **Phase 3 — Puzzle Curation (`scripts/build-puzzles.js`, `puzzles-data.js`, `puzzles.js`, `test-puzzles.js`):** Stream & curate ~1,750 Lichess CC0 puzzles across 7 books, verify 100% with `engine.js`, and build puzzle state/hint logic.
4. **Phase 4 — E-Ink UI & App Integration (`pieces.js`, `renderer.js`, `input.js`, `storage.js`, `app.js`, `index.html`, `style.css`):** Build Staunton SVGs, persistent 64-square diff renderer, coalesced tap/drag input, all modals (New/Mode, Promotion, Notation/Review, Puzzle Books, Settings), and 3-tier responsive CSS.
5. **Phase 5 — Compatibility Lint, Preview & Kindle Packaging (`test-compat.js`, `dev/preview.html`, `config.xml`, `kindle.js`, `kindle/*`):** Run full Node suite, visually verify in `preview.html` across Scribe/Paperwhite/Pure B&W, and finalize Mesquite WAF scripts.
