// Playing a Guided Game: the position on the board, whose turn it is, and every action on the game.
// Moved from GuidedGame.tsx.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CatalogGame } from '../games/gameCatalog'
import { START_FEN } from '../openings/openingExplorer'
import {
  chooseReply,
  commitMove,
  deleteGame,
  GameRequestError,
  loadGame,
  requestReply,
  startFromGame,
  startGame,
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

/** The reply settings a move or a new game is played with. */
export type PlaySettings = { manual: boolean; settingsReady: boolean; ratingValue: number; opponent: Opponent }

/**
 * The game on the board, a new one or a reopened one, and the owner's actions on it. Before a
 * game, the board shows the standard start or one of the owner's games at a chosen move; the
 * first move made starts the game there.
 */
export function useGuidedPlay({
  initialGame,
  settings,
  loadSaved,
  onSessionFailure,
}: {
  initialGame: Game | null
  settings: PlaySettings
  /** Reads the saved games again, after going back to the starting position. */
  loadSaved: () => Promise<void>
  onSessionFailure: SessionFailure
}) {
  const { manual, settingsReady, ratingValue, opponent } = settings
  const [game, setGame] = useState<Game | null>(initialGame)
  // Before a game: the side the owner plays, and one of their games to start in.
  const [side, setSide] = useState<Side>('white')
  const [chosen, setChosen] = useState<CatalogGame | null>(null)
  const chosenGame = useChosenGame(game === null ? chosen : null, onSessionFailure)
  const [busy, setBusy] = useState<'starting' | 'move' | 'reply' | 'flip' | 'takeBack' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [replyError, setReplyError] = useState<string | null>(null)
  // A move that could not be played is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)

  useUnsavedGameDiscard(game)

  // The position on the board: the game's, or before a game the standard start or the chosen game
  // at the move it is stepped to.
  const review = game === null && chosen !== null && typeof chosenGame.review === 'object' ? chosenGame.review : null
  const index = chosenGame.index
  const plies = review?.plies ?? []
  const tooLate = review !== null && index > MAX_START_PLY
  const previewFen = review === null ? START_FEN : index === 0 ? review.initialFen : plies[index - 1].fen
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

  /** Starts a game at the position on the board, with the owner playing {@code owner}. */
  const begin = async (owner: Side): Promise<Game | null> => {
    let started: Game | null = null
    try {
      started = review !== null && chosen !== null
        ? await startFromGame(chosen, index, ratingValue, opponent)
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

  /** Begins the game when the opponent moves first; in Auto, their reply follows at once. */
  const beginForOpponent = async (owner: Side) => {
    setBusy('starting')
    const started = await begin(owner)
    if (started !== null) update(started)
    setBusy(null)
  }

  /** Plays a move on the board: the owner's, or in Manual the opponent's; the first one starts the game. */
  const play = async (move: string) => {
    if (busy !== null) return
    setMessage(null)
    setReplyError(null)
    let current = game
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
        update(await commitMove(current, 'cues', NO_CHECKLIST, move))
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

  /** Asks for the opponent's reply with the current choices (Auto). */
  const askReply = async (current: Game) => {
    setBusy('reply')
    setReplyError(null)
    try {
      update(await requestReply(current, opponent, ratingValue))
    } catch (failure) {
      await fail(failure, 'Your opponent could not move.', setReplyError, current)
    } finally {
      setBusy(null)
    }
  }

  // In Auto, the opponent replies as soon as it is their turn, once for each position and side.
  const asked = useRef<string | null>(null)
  const askLatest = useEffectEvent((current: Game) => askReply(current))
  const replyKey = game === null || game.phase !== 'engine_to_move' ? null : `${game.id}-${game.ply}-${game.ownerSide}`
  useEffect(() => {
    if (replyKey === null || manual || !settingsReady || game === null || asked.current === replyKey) return
    asked.current = replyKey
    void askLatest(game)
  }, [replyKey, manual, settingsReady, game])

  /** Flipping the board hands the owner the other side; in Auto, the opponent then moves if it is their turn. */
  const flip = async () => {
    if (busy !== null) return
    setMessage(null)
    if (game === null) {
      const next: Side = side === 'white' ? 'black' : 'white'
      setSide(next)
      // It was the owner's turn, so it is now the opponent's: in Auto, the game begins with their reply.
      if (!manual && canStart && turn === 'owner') await beginForOpponent(next)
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
    setChosen(null)
    setSide('white')
    setMessage(null)
    setReplyError(null)
    setBoardKey((key) => key + 1)
    asked.current = null
    void loadSaved()
  }

  const takeBackTo = async (ply: number) => {
    if (game === null || busy !== null) return
    setBusy('takeBack')
    setMessage(null)
    try {
      update(await takeBack(game, ply))
      // The same move number and side come round again after a take-back: the opponent replies anew.
      asked.current = null
    } catch (failure) {
      await fail(failure, 'The move could not be taken back.', setMessage, game)
    } finally {
      setBusy(null)
    }
  }

  /**
   * Plays another move at an earlier position, the one after {@code at} moves: the moves after it
   * go, and play goes on from there (owner request, 2026-12-27). An opponent's reply is replaced by
   * taking back the owner's move before it and playing that move again.
   */
  const playFrom = async (at: number, move: string) => {
    if (game === null || busy !== null || !canPlayFrom(game, at)) return
    const own = game.moves[at].byOwner
    setBusy(own ? 'move' : 'reply')
    setMessage(null)
    setReplyError(null)
    let current = game
    try {
      current = await takeBack(current, own ? at : at - 1)
      // The same move number comes round again: the opponent replies anew.
      asked.current = null
      if (own) {
        update(current)
        current = await commitMove(current, 'cues', NO_CHECKLIST, move)
      } else {
        current = await commitMove(current, 'cues', NO_CHECKLIST, game.moves[at - 1].move)
        current = await chooseReply(current, move)
      }
      update(current)
    } catch (failure) {
      if (current !== game) update(current)
      setBoardKey((key) => key + 1)
      await fail(failure, 'That move could not be played.', setMessage, current)
    } finally {
      setBusy(null)
    }
  }

  /** Opens one of the owner's games on the board, just before their first mistake. */
  const choose = (entry: CatalogGame) => {
    if (game !== null && !game.saved) void deleteGame(game.id).catch(() => undefined)
    setGame(null)
    setChosen(entry)
    setSide(entry.ownerColor)
    setMessage(null)
    setBoardKey((key) => key + 1)
  }

  return {
    game, update, side, chosen, chosenGame, review, index, plies, tooLate, fen, orientation, turn, canStart,
    busy, message, setMessage, replyError, boardKey,
    play, playFrom, askReply, beginForOpponent, flip, reset, takeBackTo, choose,
  }
}
