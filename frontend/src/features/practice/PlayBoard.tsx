// One game's board, during and after it, and the owner's clock (docs/specs/bot-games.md).
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react'
import { boardPositionAfter } from '../../shared/chess/boardPosition'
import type { StepTo } from '../../shared/chess/boardSteps'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { MovesBox } from '../../shared/chess/MovesBox'
import { openingAt } from '../games/reviewData'
import { START_FEN } from '../openings/openingExplorer'
import { CommonMoves } from './GuidedGameCommonMoves'
import { playersAt } from './guidedGameText'
import { PlayArea } from './PlayArea'
import { PlayButtons } from './PlayButtons'
import { PlayEnding, type Ending } from './PlayEnding'
import { abort, checkClock, loadBotGames, offerDraw, ownerHasMoved, playFailureText, playMove, PlayRequestError, requestBotMove, requestHint, resign, takeBack, type BotGame } from './playApi'
import { RunningTimer } from './PlayTimer'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/** How long to wait before asking again while Stockfish is busy with another task. */
const BUSY_RETRY_MS = 3000
/** How long to wait before asking about the clock again when the first answer did not come. */
const CLOCK_RETRY_MS = 3000
const TICK_MS = 100

export function PlayBoard({ game, opponent, left, ownerRating, movesOn, onMovesOn, onGame, onSessionFailure }: {
  game: BotGame
  /** Stockfish's rating and the score. */
  opponent: ReactNode
  left: ReactNode
  /** The app's rating for the owner, 1500 without one; the most common moves are those of players in its Lichess group. */
  ownerRating: number
  /** The switch for the most common moves, as the page remembers it. */
  movesOn: boolean
  onMovesOn: (on: boolean) => void
  /** The game as the server now has it, or null once it was taken away. */
  onGame: (game: BotGame | null) => void
  onSessionFailure: SessionFailure
}) {
  const [busy, setBusy] = useState<'move' | 'end' | 'take-back' | 'hint' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  /** The bot could not move, and the owner has to ask again. */
  const [replyFailed, setReplyFailed] = useState(false)
  /** Abort, Draw or Resign was pressed, and waits for the owner to confirm. */
  const [ending, setEnding] = useState<Ending | null>(null)
  /** The half-moves played when Stockfish last refused a draw: it is asked once in each position. */
  const [refusedAt, setRefusedAt] = useState<number | null>(null)
  /** Stockfish's move for this state of the game; first only its piece is marked, then the whole move. */
  const [hinted, setHinted] = useState<{ game: BotGame; move: string; whole: boolean } | null>(null)
  // A move that could not be played is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  // The board can be turned round without changing sides.
  const [turned, setTurned] = useState(false)
  // Looking back at an earlier position; the next move brings the board to the game again.
  const [lookedAt, setLookedAt] = useState({ ply: game.ply, shown: game.ply })
  const players = useMemo(() => playersAt(ownerRating), [ownerRating])
  const moved = ownerHasMoved(game)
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
    if (!botTurn) {
      // After a move is taken back, the bot is asked at the same count of moves again.
      asked.current = null
      return
    }
    if (asked.current === ply) return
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

  const askDraw = async () => {
    setBusy('end')
    setMessage(null)
    try {
      update(await offerDraw(game.id))
    } catch (failure) {
      if (failure instanceof PlayRequestError && failure.code === 'draw_refused') setRefusedAt(game.ply)
      await fail(failure, 'The draw could not be offered.')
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

  // The board and the list of moves go back with the game; what was asked at a later move is forgotten.
  const undo = async () => {
    setBusy('take-back')
    setMessage(null)
    try {
      const back = await takeBack(game)
      setLookedAt({ ply: back.ply, shown: back.ply })
      setRefusedAt(null)
      update(back)
    } catch (failure) {
      await fail(failure, 'The move could not be taken back.')
    } finally {
      setBusy(null)
    }
  }

  const hint = hinted?.game === game ? hinted : null
  const showHint = async () => {
    // A hint is for the position of the game, not for the one looked back at.
    setLookedAt({ ply: game.ply, shown: game.ply })
    if (hint !== null) {
      setHinted({ ...hint, whole: true })
      return
    }
    setBusy('hint')
    setMessage(null)
    try {
      setHinted({ game, move: await requestHint(game), whole: false })
    } catch (failure) {
      if (failure instanceof PlayRequestError && failure.code === 'engine_busy') {
        setMessage('Stockfish is busy with another task, such as a game analysis. Ask for the hint again when that is done.')
      } else {
        await fail(failure, 'The hint could not be given.')
      }
    } finally {
      setBusy(null)
    }
  }

  // Help is for casual games only.
  const listed = movesOn && game.casual

  const step = (to: StepTo) => {
    const next = to === 'start' ? 0 : to === 'back' ? shown - 1 : to === 'forward' ? shown + 1 : game.ply
    setLookedAt({ ply: game.ply, shown: Math.min(game.ply, Math.max(0, next)) })
  }

  const turn = finished ? 'The game is over.' : ownerTurn ? 'It is your move.' : 'Stockfish is to move.'
  const canMove = ownerTurn && busy === null && !expired && atEnd
  return (
    <PlayArea
      label={finished ? 'The finished game' : 'The game'}
      board={(
        <InteractiveChessBoard
          key={boardKey}
          fen={atEnd ? game.fen : boardPositionAfter(START_FEN, game.moves.slice(0, shown)) ?? game.fen}
          orientation={orientation}
          label={`Play against Stockfish: you play ${game.ownerSide}. ${atEnd ? turn : 'An earlier position.'}`}
          disabled={!canMove}
          solution={null}
          initialLastMove={game.moves[shown - 1] ?? null}
          hintSquare={hint !== null && atEnd ? hint.move.slice(0, 2) : null}
          arrow={hint !== null && hint.whole && atEnd ? hint.move : null}
          navigation={{ atStart: shown === 0 || busy === 'move', atEnd, onStep: step }}
          wheelSteps
          controlsHost={controlsHost}
          actions={(
            <PlayButtons
              onRestart={finished || busy !== null ? null : () => setEnding('abort')}
              onFlip={() => setTurned(!turned)}
              moves={finished ? null : { on: listed, disabled: !game.casual, onTurn: onMovesOn }}
              within={controlsHost?.parentElement ?? null}
            />
          )}
          onMove={(move) => {
            void play(move)
            return true
          }}
        />
      )}
      opponent={opponent}
      left={(
        <>
          {left}
          {listed && !finished && (
            <div className={styles.compact}>
              {atEnd ? (
                <CommonMoves key={game.fen} fen={game.fen} played={null} title={`Most played at ${players.text}`} players={players}
                  onChoose={canMove ? (move) => void play(move) : null} />
              ) : <p className={styles.reason}>Go to the last move to see the most played moves.</p>}
            </div>
          )}
        </>
      )}
      message={(
        <>
          {message !== null && <p className={styles.error} role="alert">{message}</p>}
          {replyFailed && botTurn && (
            <button className={styles.textButton} type="button" onClick={() => void reply()}>Ask Stockfish again</button>
          )}
        </>
      )}
      actions={(
        <PlayEnding ending={ending} busy={busy !== null} finished={finished} moved={moved}
          canOfferDraw={moved && ownerTurn && refusedAt !== game.ply} casual={game.casual}
          onTakeBack={moved && ownerTurn ? () => void undo() : null}
          onHint={ownerTurn && hint?.whole !== true ? () => void showHint() : null}
          hintLabel={busy === 'hint' ? 'Thinking…' : hint === null ? 'Hint' : 'Show move'} onEnding={setEnding}
          onResign={() => void giveUp()} onDraw={() => void askDraw()} onAbort={(endStreak) => void takeAway(endStreak)} />
      )}
      moves={<MovesBox startFen={START_FEN} opening={openingAt(game.namedOpenings, shown)} moves={game.sans.map((san) => ({ san }))}
        shown={shown} onShow={(next) => setLookedAt({ ply: game.ply, shown: next })} />}
      controls={setControlsHost}
      right={game.timed && (
        <div className={styles.standing}><RunningTimer ownerMs={ownerMs} running={game.clockRunning && busy === null} /></div>
      )}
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
