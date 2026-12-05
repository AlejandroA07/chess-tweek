# Chess.com new games

Owner request, 2026-12-05: after a long break, get every chess.com game since the last download without guessing a count.

## Request and response

`POST /api/chesscom/games/retrievals` also accepts `{"mode":"new"}`. A mode other than `new`, or `new` with a `count` or `before`, is rejected with 400 `invalid_retrieval_request` before the session is checked; the same-origin and session checks are unchanged. The response adds `mode` (`"new"`, or null for a batch) and `moreAvailable`; `requested` is 200 for new games. With no chess.com game stored yet the answer is 409 `chesscom_no_stored_games`.

## Retrieval

`ChessComRetrievalService.retrieveNew` takes the end time of the account's newest stored chess.com game (`GameCatalogStore.latestEndedAt`, `MAX(last_move_at_ms)` for the account and source). It reads the archive months from the month before that game's UTC month (in case chess.com files a game under a neighbouring month) up to the newest, oldest first, one request at a time, and keeps games that ended at or after that second, oldest first. The stored game itself is read again and reported unchanged, so a game that ended in the same second is not missed.

A run stops at 200 games or 24 month requests and then reports `moreAvailable`. Because games are taken oldest first, the next run starts at the newest game this one stored and leaves no gap. Games that are not standard chess are not stored, so if a run reaches the month limit with no new standard game, a repeat would read the same months; the panel then points to a batch by number, which reads newest first.

The starting point does not depend on the username: after a change of chess.com username on Admin, the newest stored game of the old username is the starting point.

## Interface

The Get Chess.com Games panel opens on a "What to get" radio choice, new games by default. The batch fields appear only for "A number of games". The outcome names the new, updated, and skipped games and whether more remain.
