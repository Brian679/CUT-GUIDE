# Chess

A browser chess game with no dependencies or build step.

## Play

Open `index.html` in a browser. To serve it locally instead, run `python3 -m http.server` and visit http://localhost:8000.

## Features

- Full rules: castling, en passant, promotion, check, checkmate, stalemate, and draws by insufficient material, the 50-move rule and threefold repetition
- Play against the computer (Easy, Medium or Hard, as White or Black) or with two players on one device
- Click-to-move or drag-and-drop, with legal-move hints and last-move and check highlights
- Move list in standard algebraic notation, captured pieces and a material count
- Undo (Ctrl/Cmd+Z), flip board, and the game is saved automatically in the browser

## Project layout

| File | Purpose |
| --- | --- |
| `index.html`, `style.css` | Page and styling |
| `js/engine.js` | Rules engine: move generation, legality, SAN, game status |
| `js/ai.js` | Computer opponent (alpha-beta search with quiescence) |
| `js/app.js` | Board rendering, input and controls |
| `tests/` | Engine (perft) and AI tests |

## Tests

```
node tests/perft.test.js
node tests/ai.test.js
```

## Android app

`android/` wraps the game in a WebView app. Build the APK on Ubuntu with:

```
sudo apt-get install aapt apksigner dalvik-exchange android-sdk-platform-23 zipalign
android/build.sh   # → android/build/chess.apk
```

Pass `KEYSTORE=/path/to/key.keystore` (plus `KS_PASS` and `KS_ALIAS`) to sign with your own key; otherwise a new key is generated in `android/`. Updates must be signed with the same key as the installed app.
