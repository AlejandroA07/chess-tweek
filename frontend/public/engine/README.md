# Stockfish for the browser

These files are the unchanged "lite, single-threaded" build of [Stockfish.js](https://github.com/nmrugg/stockfish.js), taken from the npm package `stockfish` 19.0.2. The app uses them only when no working Stockfish is found on the Mac. `docs/specs/browser-stockfish.md` holds the rules.

- Licence: GPL-3.0, in `Copying.txt`. The engine is a separate program: the app exchanges UCI text with it.
- Source: <https://github.com/nmrugg/stockfish.js/tree/v19.0.2>, commit `55241285442a62f7bc60760b9c845298f539e63b`.
- They are copied here because the npm package holds five builds and downloads 161 MB.

SHA-256:

```
2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c  stockfish-19-lite-single.js
ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de  stockfish-19-lite-single.wasm
```

To update, replace both files from a newer package, then this list, the file name in `frontend/src/app/browserEngine.ts`, and the checksums in `BrowserEngineFilesTest`.
