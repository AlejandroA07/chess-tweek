// One game's board, before, during, and after it, and the owner's clock (docs/specs/bot-games.md).
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react'
import { boardPositionAfter } from '../../shared/chess/boardPosition'
import type { StepTo } from '../../shared/chess/boardSteps'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { START_FEN } from '../openings/openingExplorer'
import { BoardIcon } from './GuidedGame'
import { CommonMoves } from './GuidedGameCommonMoves'
import { PlayArea } from './PlayArea'
import { PlayEnding, type Ending } from './PlayEnding'
import { PlaySwitchBox } from './PlaySwitchBox'
import { abort, checkClock, loadBotGames, markCommonMoves, ownerHasMoved, playFailureText, playMove, PlayRequestError, requestBotMove, resign, type BotGame } from './playApi'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/** How long to wait before asking again while Stockfish is busy with another task. */
const BUSY_RETRY_MS = 3000
/** How long to wait before asking about the clock again when the first answer did not come. */
const CLOCK_RETRY_MS = 3000
const TICK_MS = 100

export function PlayBoard({ game, changing, left, message: pageMessage, right, movesOn, onMovesOn, onSwitchSides, onGame, onSessionFailure }: {
  game: BotGame
  /** Another game is being set up in this one's place, so no move is taken. */
  changing: boolean
  left: ReactNode
  /** What went wrong on the page; it shows before the board's own message. */
  message: ReactNode
  /** The right column around the owner's time left. */
  right: (ownerMs: number, running: boolean) => ReactNode
  /** The switch for the most common moves, as the page remembers it. */
  movesOn: boolean
  onMovesOn: (on: boolean) => void
  /** Takes the other side before the first move; null when the chosen opening decides the side. */
  onSwitchSides: (() => void) | null
  /** The game as the server now has it, or null once it was taken away. */
  onGame: (game: BotGame | null) => void
  onSessionFailure: SessionFailure
}) {
  const [busy, setBusy] = useState<'move' | 'end' | 'moves' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  /** The bot could not move, and the owner has to ask again. */
  const [replyFailed, setReplyFailed] = useState(false)
  /** Resign or Abort was pressed, and waits for the owner to confirm. */
  const [ending, setEnding] = useState<Ending | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsId = useId()
  // A move that could not be played is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  // During and after the game the board can be turned round without changing sides.
  const [turned, setTurned] = useState(false)
  // Looking back at an earlier position; the next move brings the board to the game again.
  const [lookedAt, setLookedAt] = useState({ ply: game.ply, shown: game.ply })
  const started = ownerHasMoved(game)
  const finished = game.phase === 'finished'
  const ownerTurn = game.phase === 'owner_to_move'
  const shown = lookedAt.ply === game.ply ? lookedAt.shown : game.ply
  const atEnd = shown === game.ply
  const orientation = turned ? game.ownerSide === 'white' ? 'black' : 'white' : game.ownerSide

  // An answer to a game that has left the page is not shown over the one in its place.
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => { gone.current = true }
  }, [])
  const update = (next: BotGame | null) => {
    if (!gone.current) onGame(next)
  }

  const fail = async (failure: unknown, fallback: string) => {
    if (gone.current || reportSessionFailure(failure, onSessionFailure)) return
    if (failure instanceof PlayRequestError && (failure.code === 'stale' || failure.code === 'not_found')) {
      // Another tab played on, or the game ended there: show it as it is now.
      try {
        update((await loadBotGames()).game)
        setMessage(null)
        return
      } catch {
        // The fallback below says that nothing could be done.
      }
    }
    setMessage(playFailureText(failure, fallback))
  }

  const play = async (move: string) => {
    if (busy !== null || !ownerTurn) return
    setBusy('move')
    setMessage(null)
    try {
      update(await playMove(game, move))
    } catch (failure) {
      setBoardKey((key) => key + 1)
      await fail(failure, 'Your move could not be played.')
    } finally {
      setBusy(null)
    }
  }

  // The bot moves as soon as it is its turn, asked once for each move, and again while it is busy.
  const retry = useRef<number | undefined>(undefined)
  const reply = async () => {
    setReplyFailed(false)
    try {
      update(await requestBotMove(game))
      setMessage(null)
    } catch (failure) {
      await fail(failure, 'Stockfish could not move.')
      if (gone.current) return
      if (failure instanceof PlayRequestError && failure.code === 'engine_busy') {
        retry.current = window.setTimeout(() => void reply(), BUSY_RETRY_MS)
      } else {
        setReplyFailed(true)
      }
    }
  }
  const askLatest = useEffectEvent(() => reply())
  const asked = useRef<number | null>(null)
  const { ply } = game
  const botTurn = game.phase === 'bot_to_move'
  useEffect(() => {
    if (!botTurn || asked.current === ply) return
    asked.current = ply
    void askLatest()
  }, [botTurn, ply])
  useEffect(() => () => window.clearTimeout(retry.current), [])

  // At zero the server's clock decides; when it still has a moment left, the new time is counted down.
  const timeIsUp = async () => {
    try {
      update(await checkClock(game.id))
    } catch (failure) {
      await fail(failure, 'The clock could not be checked.')
    }
  }
  const ownerMs = useOwnerClock(game, busy !== null, () => void timeIsUp())
  const expired = game.clockRunning && ownerMs <= 0

  const giveUp = async () => {
    setBusy('end')
    setMessage(null)
    try {
      update(await resign(game.id))
    } catch (failure) {
      await fail(failure, 'The game could not be resigned.')
    } finally {
      setEnding(null)
      setBusy(null)
    }
  }

  const takeAway = async (endStreak: boolean) => {
    setBusy('end')
    setMessage(null)
    try {
      const left = await abort(game.id, endStreak)
      setEnding(null)
      update(left)
    } catch (failure) {
      const code = failure instanceof PlayRequestError ? failure.code : null
      if (code === 'losing') {
        setEnding('abort-losing')
      } else if (code !== null && code.startsWith('engine_')) {
        setEnding('abort-unjudged')
      } else {
        setEnding(null)
        await fail(failure, 'The game could not be aborted.')
      }
    } finally {
      setBusy(null)
    }
  }

  // The moves show only once the server has marked the game, so that it cannot count.
  const listed = movesOn && game.commonMoves
  const turnMoves = async (on: boolean) => {
    if (!on && started) {
      onMovesOn(false)
      return
    }
    setBusy('moves')
    setMessage(null)
    try {
      update(await markCommonMoves(game.id, on))
      onMovesOn(on)
    } catch (failure) {
      await fail(failure, 'The most common moves could not be switched.')
    } finally {
      setBusy(null)
    }
  }

  const step = (to: StepTo) => {
    const next = to === 'start' ? 0 : to === 'back' ? shown - 1 : to === 'forward' ? shown + 1 : game.ply
    setLookedAt({ ply: game.ply, shown: Math.min(game.ply, Math.max(0, next)) })
  }

  const turn = finished ? 'The game is over.' : ownerTurn ? 'It is your move.' : 'Stockfish is to move.'
  const canMove = ownerTurn && busy === null && !expired && !changing && atEnd
  const canFlip = started || (onSwitchSides !== null && !changing && busy === null)
  return (
    <PlayArea
      label={finished ? 'The finished game' : started ? 'The game' : 'New game'}
      board={(
        <InteractiveChessBoard
          key={boardKey}
          fen={atEnd ? game.fen : boardPositionAfter(START_FEN, game.moves.slice(0, shown)) ?? game.fen}
          orientation={orientation}
          label={`Play against Stockfish: you play ${game.ownerSide}. ${atEnd ? turn : 'An earlier position.'}`}
          disabled={!canMove}
          solution={null}
          initialLastMove={game.moves[shown - 1] ?? null}
          navigation={{ atStart: shown === 0 || busy === 'move', atEnd, onStep: step }}
          wheelSteps
          controlsHost={controlsHost}
          actions={(
            <>
              <button
                className={styles.iconButton}
                type="button"
                title="Starting position"
                aria-label="Starting position"
                disabled={!started || finished || busy !== null}
                onClick={() => setEnding('abort')}
              >
                <BoardIcon name="restart" />
              </button>
              <button
                className={styles.iconButton}
                type="button"
                title={canFlip || changing ? 'Flip board' : 'The chosen opening decides your side'}
                aria-label="Flip board"
                disabled={!canFlip}
                onClick={() => started ? setTurned(!turned) : onSwitchSides?.()}
              >
                <BoardIcon name="flip" />
              </button>
              <button
                className={styles.iconButton}
                type="button"
                title="Settings"
                aria-label="Settings"
                aria-haspopup="dialog"
                aria-expanded={settingsOpen}
                aria-controls={settingsOpen ? settingsId : undefined}
                disabled={finished}
                onClick={() => setSettingsOpen(!settingsOpen)}
              >
                <BoardIcon name="settings" />
              </button>
            </>
          )}
          onMove={(move) => {
            void play(move)
            return true
          }}
        />
      )}
      left={(
        <>
          {left}
          {listed && !finished && (
            <div className={styles.compact}>
              {atEnd ? (
                <CommonMoves key={game.fen} fen={game.fen} played={null} title="Most played in Lichess"
                  onChoose={canMove ? (move) => void play(move) : null} />
              ) : <p className={styles.reason}>Go to the last move to see the most played moves.</p>}
            </div>
          )}
        </>
      )}
      message={pageMessage ?? (
        <>
          {message !== null && <p className={styles.error} role="alert">{message}</p>}
          {replyFailed && botTurn && (
            <button className={styles.textButton} type="button" onClick={() => void reply()}>Ask Stockfish again</button>
          )}
          {started && !finished && (
            <PlayEnding ending={ending} busy={busy !== null} onEnding={setEnding} onResign={() => void giveUp()}
              onAbort={(endStreak) => void takeAway(endStreak)} />
          )}
        </>
      )}
      settings={settingsOpen && !finished && (
        // While Stockfish moves, its answer would cross the switch's.
        <PlaySwitchBox id={settingsId} on={listed} disabled={busy !== null || changing || (botTurn && !replyFailed)}
          within={controlsHost?.parentElement ?? null} onTurn={(on) => void turnMoves(on)} onClose={() => setSettingsOpen(false)} />
      )}
      controls={setControlsHost}
      right={right(ownerMs, game.clockRunning && busy === null)}
    />
  )
}

/**
 * The owner's time left, counted down from the server's last answer; it stands still while a move or
 * a resignation is sent. At zero `onZero` asks the server.
 */
function useOwnerClock(game: BotGame, stopped: boolean, onZero: () => void) {
  const [counted, setCounted] = useState({ game, elapsed: 0 })
  const running = game.clockRunning && !stopped
  // Another answer starts from its own time.
  const elapsed = counted.game === game ? counted.elapsed : 0
  const started = useRef<{ game: BotGame; at: number } | null>(null)
  const zero = useEffectEvent(onZero)
  useEffect(() => {
    const now = performance.now()
    if (started.current?.game !== game) started.current = { game, at: now }
    const { at } = started.current
    if (!running) return
    let asked = -Infinity
    const timer = window.setInterval(() => {
      const time = performance.now()
      setCounted({ game, elapsed: time - at })
      if (time - at >= game.ownerMs && time - asked >= CLOCK_RETRY_MS) {
        asked = time
        zero()
      }
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [game, running])
  return Math.max(0, game.ownerMs - elapsed)
}
