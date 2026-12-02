# Cats Blocks — PawBlast

Canvas and JavaScript port of the Unity game, for Telegram Mini Apps. Same rules: an 8×8 board, three cat pieces, full rows and columns clear. The deal, the hidden skill rating and the score are the Unity director (`PieceDirector`, `SetSolver`, `PlayerSkill`, `CatsBalance`).

## Run

From this folder:

```
npm start
```

Opens a static server on port 8080. The page is one canvas; it also runs in a desktop browser.

`npm test` checks the bitboard, the cat chains and that dealt sets stay solvable.

## Telegram

Host this folder on HTTPS. In BotFather, set the menu button or `setWebApp` URL to that address. The page calls `Telegram.WebApp.ready()`, `expand()` and `disableVerticalSwipes()`, and uses Telegram haptics when the app is open inside Telegram.

Language follows the Telegram user (`ru`, `uk`, `be` → Russian) and otherwise the browser. One continue per run plays an AdsGram rewarded ad (`js/ads.js`) and is granted only after the video finishes.

The run is saved in `localStorage` after every move.

## Credit

Music: "Snowy Village" by Louswan (OpenGameArt, CC-BY 3.0).

The game itself is proprietary. See `LICENSE`.
