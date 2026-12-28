// Playing a Guided Game: the position on the board, whose turn it is, and every action on the game.
// Moved from GuidedGame.tsx.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CatalogGame } from '../games/gameCatalog'
import { START_FEN, type Line } from '../openings/openingExplorer'
import {
  chooseReply,
  commitMove,
  deleteGame,
  GameRequestError,
  loadGame,
  playMove,
  requestReply,
  requestVerdict,
  startFromGame,
  startGame,
  startLine,
  switchSide,
  takeBack,
  type GuidedGame as Game,
  type Opponent,
  type Side,
} from './guidedGameApi'
import { failureText } from './guidedGameText'
import { canPlayFrom, MAX_START_PLY, type Turn } from './guidedGamePosition'
import { useChosenGame } from './GuidedGameStart'
import { STEPS, type Answer, type Step } from './thinkingPracticeApi'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { useUnsavedGameDiscard } from './useUnsavedGameDiscard'

/**
 * The routine answers sent with every move. The page shows no checklist (owner request,
 * 2026-12-09), so each step is recorded as not ticked; the server's answer format is unchanged.
 */
const NO_CHECKLIST = Object.fromEntries(STEPS.map((step) => [step, { text: '', notSure: true }])) as Record<Step, Answer>

/** The switches and reply settings a move or a new game is played with. */
export type PlaySettings = {
  autoreplay: boolean
  stockfishReplies: boolean
  verdicts: boolean
  settingsReady: boolean
  ratingValue: number
  opponent: Opponent
}

/**
 * The game on the board, a new one or a reopened one, and the owner's actions on it. Before a
 * game, the board shows the standard start, a line, or one of the owner's games at a chosen move;
 * the first move made starts the game there.
 */
export function useGuidedPlay({
  initialGame,
  initialLine,
  settings,
  loadSaved,
  onSessionFailure,
}: {
  initialGame: Game | null
  /** The line the address opens on the board, or null. */
  initialLine: Line | null
  settings: PlaySettings
  /** Reads the saved games again, after going back to the starting position. */
  loadSaved: () => Promise<void>
  onSessionFailure: SessionFailure
}) {
  const { autoreplay, stockfishReplies, verdicts, settingsReady, ratingValue, opponent } = settings
  const [game, setGame] = useState<Game | null>(initialGame)
  // Before a game: the side the owner plays, and one of their games to start in.
  const [side, setSide] = useState<Side>('white')
  const [chosen, setChosen] = useState<CatalogGame | null>(null)
  // The line opened on the board, and how many of its moves are shown.
  const [line, setLine] = useState(initialLine)
  const [lineIndex, setLineIndex] = useState(initialLine?.moves.length ?? 0)
  const chosenGame = useChosenGame(game === null ? chosen : null, onSessionFailure)
  const [busy, setBusy] = useState<'starting' | 'move' | 'reply' | 'verdict' | 'flip' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [replyError, setReplyError] = useState<string | null>(null)
  // The position and side a reply was last asked for.
  const asked = useRef<string | null>(null)
  // A move that could not be played is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)

  // Where Lichess had no reply and Stockfish may not give one: from there on the owner moves both sides.
  const [noReplies, setNoReplies] = useState<{ game: number; ply: number } | null>(null)
  const repliesOver = autoreplay && !stockfishReplies && game !== null && noReplies !== null
    && noReplies.game === game.id && game.ply >= noReplies.ply
  const bothSides = !autoreplay || repliesOver

  useUnsavedGameDiscard(game)

  // The position on the board: the game's, or before a game the standard start, or the line or the
  // chosen game at the move it is stepped to.
  const review = game === null && chosen !== null && typeof chosenGame.review === 'object' ? chosenGame.review : null
  const preview = game !== null ? null
    : line !== null ? { start: line.start, plies: line.moves, openings: line.openings }
    : review !== null ? { start: review.initialFen, plies: review.plies, openings: review.openings } : null
  const index = line === null ? chosenGame.index : lineIndex
  const setIndex = line === null ? chosenGame.setIndex : setLineIndex
  const plies: readonly { uci: string; san: string; fen: string }[] = preview?.plies ?? []
  const tooLate = review !== null && index > MAX_START_PLY
  const previewFen = preview === null ? START_FEN : index === 0 ? preview.start : plies[index - 1].fen
  const fen = game?.fen ?? previewFen
  const orientation: Side = game?.ownerSide ?? side
  const whiteToMove = fen.split(' ')[1] === 'w'
  const turn: Turn = game === null
    ? whiteToMove === (side === 'white') ? 'owner' : 'opponent'
    : game.phase === 'finished' ? 'over' : game.phase === 'owner_to_move' ? 'owner' : 'opponent'
  const previewReady = game === null && (chosen === null || review !== null) && !tooLate
  const canStart = previewReady && settingsReady && busy === null

  const update = useCallback((next: Game) => setGame(next), [])

  /** Hands a lost session to the shell, reloads the game after a stale request, or says what went wrong. */
  const fail = useCallback(async (failure: unknown, fallback: string, show: (text: string) => void, current: Game | null) => {
    if (reportSessionFailure(failure, onSessionFailure)) return
    if (failure instanceof GameRequestError && failure.code === 'stale' && current !== null) {
      try {
        update(await loadGame(current.id))
        show('The game had already moved on, perhaps in another tab. It is shown as it is now.')
      } catch {
        show('The game could not be loaded. Try again.')
      }
      return
    }
    show(failureText(failure, fallback))
  }, [onSessionFailure, update])

  /** Starts a game after the first {@code at} moves on the board, with the owner playing {@code owner}. */
  const begin = async (owner: Side, at = index): Promise<Game | null> => {
    let started: Game | null = null
    try {
      started = review !== null && chosen !== null
        ? await startFromGame(chosen, at, ratingValue, opponent)
        : line !== null
          ? await startLine(owner, line.start === START_FEN ? null : line.start,
            line.moves.slice(0, at).map((move) => move.uci), ratingValue, opponent)
          : await startGame(owner, ratingValue, opponent)
      return started.ownerSide === owner ? started : await switchSide(started)
    } catch (error) {
      // A game started but not handed the owner's side is not shown, so it is discarded here.
      if (started !== null) void deleteGame(started.id).catch(() => undefined)
      setBoardKey((key) => key + 1)
      if (reportSessionFailure(error, onSessionFailure)) return null
      setMessage(error instanceof GameRequestError && error.code === 'game_not_found'
        ? 'A game cannot start there: the game may have ended at that move, or it is no longer stored. Choose another position.'
        : 'The game could not be started. Nothing has changed; try again.')
      return null
    }
  }

  /**
   * Keeps the owner's move. Against an opponent with the verdicts on it is judged first, so the
   * reply comes after the verdict; otherwise it is kept at once, and judged from the board.
   */
  const keepMove = (current: Game, move: string) => verdicts && !bothSides
    ? commitMove(current, 'cues', NO_CHECKLIST, move)
    : playMove(current, move)

  /** Begins the game when the opponent moves first; with Autoreplay, their reply follows at once. */
  const beginForOpponent = async (owner: Side) => {
    setBusy('starting')
    const started = await begin(owner)
    if (started !== null) update(started)
    setBusy(null)
  }

  /** A game with the whole line on the board, to be saved before any move of its own. */
  const beginLine = async () => {
    if (!canStart) return null
    setBusy('starting')
    try {
      return await begin(side, line?.moves.length)
    } finally {
      setBusy(null)
    }
  }

  /** Plays a move on the board, the owner's or, moving both sides, the other's; the first one starts the game. */
  const play = async (move: string) => {
    if (busy !== null) return
    setMessage(null)
    setReplyError(null)
    let current = game
    if (current === null && line !== null && line.moves[index]?.uci === move) {
      // The line's own next move steps on through it.
      setLineIndex(index + 1)
      return
    }
    if (current === null) {
      if (!canStart) return
      setBusy('starting')
      current = await begin(side)
      if (current === null) {
        setBusy(null)
        return
      }
      update(current)
    }
    const ownerMove = current.phase === 'owner_to_move'
    setBusy(ownerMove ? 'move' : 'reply')
    try {
      if (ownerMove) {
        update(await keepMove(current, move))
      } else {
        update(await chooseReply(current, move))
      }
    } catch (failure) {
      setBoardKey((key) => key + 1)
      await fail(failure, ownerMove ? 'Your move could not be saved.' : 'That reply could not be played.', setMessage, current)
    } finally {
      setBusy(null)
    }
  }

  /** Asks for the opponent's reply with the current choices (Autoreplay). */
  const askReply = async (current: Game) => {
    setBusy('reply')
    setReplyError(null)
    try {
      update(await requestReply(current, opponent, ratingValue, stockfishReplies))
    } catch (failure) {
      if (failure instanceof GameRequestError && failure.code === 'no_replies_left') {
        setNoReplies({ game: current.id, ply: current.ply })
        // Turning Stockfish's replies on asks again here.
        asked.current = null
        return
      }
      await fail(failure, 'Your opponent could not move.', setReplyError, current)
    } finally {
      setBusy(null)
    }
  }

  // With Autoreplay, the opponent replies as soon as it is their turn, once for each position and side.
  const askLatest = useEffectEvent((current: Game) => askReply(current))
  const replyKey = game === null || game.phase !== 'engine_to_move' ? null : `${game.id}-${game.ply}-${game.ownerSide}`
  useEffect(() => {
    if (replyKey === null || bothSides || busy !== null || !settingsReady || game === null || asked.current === replyKey) return
    asked.current = replyKey
    void askLatest(game)
  }, [replyKey, bothSides, busy, settingsReady, game])

  /** Asks Stockfish for a verdict on the move at {@code ply}, by either side, and keeps it with that move. */
  const judge = async (ply: number, failed: (text: string) => void) => {
    if (game === null || busy !== null) return
    setBusy('verdict')
    try {
      const next = await requestVerdict(game, ply)
      // Only the verdict is taken over: saving or stopping can have changed the rest meanwhile.
      setGame((current) => current === null || current.id !== next.id || current.moves[ply]?.fen !== next.moves[ply]?.fen
        ? current
        : { ...current, moves: current.moves.map((move, at) => at === ply ? next.moves[ply] : move) })
    } catch (failure) {
      // Marked before anything is said, so a failure is never asked again by itself.
      failed('')
      await fail(failure, 'The move could not be judged.', failed, game)
    } finally {
      setBusy(null)
    }
  }

  /** Flipping the board hands the owner the other side; with Autoreplay, the opponent then moves if it is their turn. */
  const flip = async () => {
    if (busy !== null) return
    setMessage(null)
    if (game === null) {
      const next: Side = side === 'white' ? 'black' : 'white'
      setSide(next)
      // It was the owner's turn, so it is now the opponent's: with Autoreplay, the game begins with their reply.
      if (autoreplay && canStart && turn === 'owner') await beginForOpponent(next)
      return
    }
    if (game.phase === 'finished') {
      setMessage('A finished game cannot switch sides. Take a move back, or go to the starting position.')
      return
    }
    setBusy('flip')
    try {
      update(await switchSide(game))
    } catch (failure) {
      await fail(failure, 'The board could not be flipped.', setMessage, game)
    } finally {
      setBusy(null)
    }
  }

  /** Back to the standard starting position for a new game; an unsaved game is discarded. */
  const reset = () => {
    if (game !== null && !game.saved) void deleteGame(game.id).catch(() => undefined)
    setGame(null)
    setLine(null)
    setChosen(null)
    setSide('white')
    setMessage(null)
    setReplyError(null)
    setBoardKey((key) => key + 1)
    asked.current = null
    void loadSaved()
  }

  /**
   * Plays another move at an earlier position, the one after {@code at} moves: the moves after it
   * go, and play goes on from there (owner request, 2026-12-27), whichever side moved there.
   */
  const playFrom = async (at: number, move: string, savedMayChange: boolean) => {
    if (game === null || busy !== null || !canPlayFrom(game, at, savedMayChange)) return
    setBusy(game.moves[at].byOwner ? 'move' : 'reply')
    setMessage(null)
    setReplyError(null)
    let current = game
    try {
      current = await takeBack(current, at)
      // The same move number comes round again: the opponent replies anew, and Lichess may have games.
      asked.current = null
      if (noReplies !== null && at < noReplies.ply) setNoReplies(null)
      update(current)
      current = current.phase === 'owner_to_move' ? await keepMove(current, move) : await chooseReply(current, move)
      update(current)
    } catch (failure) {
      if (current !== game) update(current)
      setBoardKey((key) => key + 1)
      await fail(failure, 'That move could not be played.', setMessage, current)
    } finally {
      setBusy(null)
    }
  }

  /** Opens another line on the board, seen from {@code owner}'s side; an unsaved game is discarded. */
  const openLine = (next: Line, owner: Side) => {
    if (game !== null && !game.saved) void deleteGame(game.id).catch(() => undefined)
    setGame(null)
    setChosen(null)
    setLine(next)
    setLineIndex(next.moves.length)
    setSide(owner)
    setMessage(null)
    setReplyError(null)
    setBoardKey((key) => key + 1)
    asked.current = null
  }

  /** Opens one of the owner's games on the board, just before their first mistake. */
  const choose = (entry: CatalogGame) => {
    if (game !== null && !game.saved) void deleteGame(game.id).catch(() => undefined)
    setGame(null)
    setLine(null)
    setChosen(entry)
    setSide(entry.ownerColor)
    setMessage(null)
    setBoardKey((key) => key + 1)
  }

  return {
    game, update, side, chosen, review, preview, line, index, setIndex, plies, tooLate, fen, orientation, turn, canStart,
    busy, message, setMessage, replyError, boardKey, bothSides, repliesOver,
    play, playFrom, judge, askReply, beginForOpponent, beginLine, openLine, flip, reset, choose,
  }
}
