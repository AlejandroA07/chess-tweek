// A game being played: the board and the clocks, and nothing else (docs/specs/bot-games.md, decision 3).
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { PlayArea } from './PlayArea'
import { checkClock, loadBotGames, playFailureText, playMove, PlayRequestError, requestBotMove, resign, type BotGame } from './playApi'
import { clockText } from './playText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/** How long to wait before asking again while Stockfish is busy with another task. */
const BUSY_RETRY_MS = 3000
/** How long to wait before asking about the clock again when the first answer did not come. */
const CLOCK_RETRY_MS = 3000
const TICK_MS = 100

export function PlayBoard({ game, onGame, onSessionFailure }: {
  game: BotGame
  /** The game as the server now has it, or null once it was taken away. */
  onGame: (game: BotGame | null) => void
  onSessionFailure: SessionFailure
}) {
  const [busy, setBusy] = useState<'move' | 'resign' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  /** The bot could not move, and the owner has to ask again. */
  const [replyFailed, setReplyFailed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // A move that could not be played is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)
  // The place under the owner's clock that holds the Resign button.
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const ownerTurn = game.phase === 'owner_to_move'

  const fail = async (failure: unknown, fallback: string) => {
    if (reportSessionFailure(failure, onSessionFailure)) return
    if (failure instanceof PlayRequestError && (failure.code === 'stale' || failure.code === 'not_found')) {
      // Another tab played on, or the game ended there: show it as it is now.
      try {
        onGame((await loadBotGames()).game)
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
      onGame(await playMove(game, move))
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
      onGame(await requestBotMove(game))
      setMessage(null)
    } catch (failure) {
      await fail(failure, 'Stockfish could not move.')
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
  useEffect(() => {
    if (ownerTurn || asked.current === ply) return
    asked.current = ply
    void askLatest()
  }, [ownerTurn, ply])
  useEffect(() => () => window.clearTimeout(retry.current), [])

  // At zero the server's clock decides; when it still has a moment left, the new time is counted down.
  const timeIsUp = async () => {
    try {
      onGame(await checkClock(game.id))
    } catch (failure) {
      await fail(failure, 'The clock could not be checked.')
    }
  }
  const ownerMs = useOwnerClock(game, busy !== null, () => void timeIsUp())
  const expired = game.clockRunning && ownerMs <= 0

  const giveUp = async () => {
    setBusy('resign')
    setMessage(null)
    try {
      onGame(await resign(game.id))
    } catch (failure) {
      setConfirming(false)
      await fail(failure, 'The game could not be resigned.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <PlayArea
      label="The game"
      board={(
        <InteractiveChessBoard
          key={boardKey}
          fen={game.fen}
          orientation={game.ownerSide}
          label={`Play against Stockfish: you play ${game.ownerSide}. ${ownerTurn ? 'It is your move.' : 'Stockfish is to move.'}`}
          disabled={!ownerTurn || busy !== null || expired}
          solution={null}
          initialLastMove={game.lastMove}
          plain
          controlsHost={controlsHost}
          actions={confirming ? (
            <>
              <button className={styles.primaryButton} type="button" disabled={busy !== null} onClick={() => void giveUp()}>
                Resign the game
              </button>
              <button className={styles.secondaryButton} type="button" disabled={busy !== null} onClick={() => setConfirming(false)}>
                Keep playing
              </button>
            </>
          ) : (
            <button className={styles.secondaryButton} type="button" disabled={busy !== null} onClick={() => setConfirming(true)}>
              Resign
            </button>
          )}
          onMove={(move) => {
            void play(move)
            return true
          }}
        />
      )}
      right={(
        <div className={styles.gameSide}>
          <Clock label="Stockfish's clock" ms={game.botMs} running={false} />
          <div className={styles.gameMessage}>
            {message !== null && <p className={styles.error} role="alert">{message}</p>}
            {replyFailed && !ownerTurn && (
              <button className={styles.textButton} type="button" onClick={() => void reply()}>Ask Stockfish again</button>
            )}
          </div>
          <Clock label="Your clock" ms={ownerMs} running={game.clockRunning && busy === null} />
          <div className={styles.gameActions} ref={setControlsHost} />
        </div>
      )}
    />
  )
}

function Clock({ label, ms, running }: { label: string; ms: number; running: boolean }) {
  return (
    <div className={styles.clock} role="timer" aria-label={label} data-running={running || undefined}>
      {clockText(ms)}
    </div>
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
