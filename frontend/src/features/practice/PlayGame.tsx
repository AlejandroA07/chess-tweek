// Play against Stockfish: a clean game against Stockfish at a chosen rating (docs/specs/bot-games.md).
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { routePath } from '../../shared/ui/routePath'
import { gameReviewHref } from '../games/gameRef'
import { loadBotGames, ownerHasMoved, playFailureText, PlayRequestError, startBotGame, type BotGame, type BotHome, type GameSettings } from './playApi'
import { BoardIcon } from './GuidedGame'
import { PlayArea, StillBoard } from './PlayArea'
import { PlayBoard } from './PlayBoard'
import { PlayOpenings, PlayStanding } from './PlaySetup'
import { resultText } from './playText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { useStoredSwitch } from '../../shared/ui/useStoredSwitch'
import { THINKING_HOME } from './trainingRoutes'
import styles from './ThinkingPractice.module.css'

/** One board: the game that stands ready, the one being played, or the one that just ended. */
export function PlayGame({ onSessionFailure }: { onSessionFailure: SessionFailure }) {
  // Never kept for the next visit: a game goes on after this read, so the page has to open on the
  // game as it is by then, not on the one it opened with last time.
  const query = useQuery({ queryKey: ['bot-games'], queryFn: ({ signal }) => loadBotGames(signal), gcTime: 0 })
  const lost = useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, lost === true)
  return (
    <div className={styles.page}>
      <Link className={styles.cornerLink} to={routePath(THINKING_HOME)} title="Back to Practice dashboard" aria-label="Back to Practice dashboard">
        <BoardIcon name="back" />
      </Link>
      {view.kind === 'loading' && <PlayArea label="Play against Stockfish" left={<p role="status">Loading your games…</p>} />}
      {view.kind === 'error' && (
        <PlayArea label="Play against Stockfish" left={(
          <div role="alert">
            <p>Your games could not be loaded.</p>
            <button className={styles.textButton} type="button" onClick={() => void query.refetch()}>Try again</button>
          </div>
        )} />
      )}
      {view.kind === 'ready' && (
        <PlayScreen home={view.data} reload={() => query.refetch()} onSessionFailure={onSessionFailure} />
      )}
    </div>
  )
}

/** Where the page remembers whether the most common moves show. */
const COMMON_MOVES_KEY = 'chess-tweek.play-stockfish.common-moves'

function PlayScreen({ home, reload, onSessionFailure }: {
  home: BotHome
  reload: () => Promise<unknown>
  onSessionFailure: SessionFailure
}) {
  // The game on the board. One that was over when the page opened makes room for the next.
  const [game, setGame] = useState<BotGame | null>(home.game?.phase === 'finished' ? null : home.game)
  const [settings, setSettings] = useState<GameSettings>(() => firstSettings(home))
  const [changing, setChanging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [movesOn, setMovesOn] = useStoredSwitch(COMMON_MOVES_KEY, false)

  // A game always stands ready on the server, so that Stockfish has moved when the owner is Black and
  // the first move begins it. Every choice sets up another in its place, one after the other; of
  // several quick choices only the last matters.
  const last = useRef(0)
  const queue = useRef(Promise.resolve())
  const prepare = (next: GameSettings) => {
    const number = ++last.current
    setSettings(next)
    setError(null)
    setChanging(true)
    queue.current = queue.current.then(async () => {
      if (number !== last.current) return
      let ready: BotGame | null = null
      let failed: string | null = null
      try {
        ready = await startBotGame(next, movesOn)
      } catch (failure) {
        if (!reportSessionFailure(failure, onSessionFailure)) {
          failed = playFailureText(failure, 'The game could not be set up.')
          // Another tab began a game: go on with that one.
          if (failure instanceof PlayRequestError && failure.code === 'in_progress') {
            ready = await loadBotGames().then((now) => now.game, () => null)
            if (ready !== null) failed = null
          }
        }
      }
      if (number !== last.current) return
      if (ready !== null) {
        setGame(ready)
        if (ownerHasMoved(ready)) setSettings(settingsOf(ready))
      }
      setError(failed)
      setChanging(false)
    })
  }

  const prepareFirst = useEffectEvent(() => {
    // Nothing stands ready yet, or it was chosen with a repertoire that is gone.
    if (game === null || (!ownerHasMoved(game) && game.openings.length !== settings.openings.length)) prepare(settings)
  })
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    prepareFirst()
  }, [])

  const started = game !== null && ownerHasMoved(game)
  const finished = game?.phase === 'finished'
  const standing = (ownerMs: number, running: boolean) => (
    <PlayStanding home={home} settings={settings} locked={started} counts={game?.commonMoves !== true} running={running} onChange={prepare}
      ownerMs={started ? ownerMs : settings.minutes * 60_000} />
  )
  const left = finished
    ? <Result game={game} onNext={() => prepare({ ...settings, side: 'white' })} />
    : started ? null
      : <PlayOpenings home={home} openings={settings.openings} onChange={(openings) => prepare({ ...settings, side: 'white', openings })} />
  const message = error === null ? null : (
    <div role="alert">
      <p className={styles.error}>{error}</p>
      <button className={styles.textButton} type="button" onClick={() => prepare(settings)}>Try again</button>
    </div>
  )

  if (game === null) {
    return (
      <PlayArea label="New game" left={left} message={message} right={standing(0, false)}
        board={<StillBoard label="The starting position" orientation={settings.side} />} />
    )
  }
  return (
    <PlayBoard
      key={game.id}
      game={game}
      changing={changing || error !== null}
      left={left}
      message={message}
      right={standing}
      movesOn={movesOn}
      onMovesOn={setMovesOn}
      onSwitchSides={settings.openings.length > 0 ? null
        : () => prepare({ ...settings, side: settings.side === 'white' ? 'black' : 'white' })}
      onGame={(next) => {
        if (next === null) {
          // Aborted: its board goes at once, so a late answer about it changes nothing. The next one
          // is set up, and the streak may have ended.
          setGame(null)
          prepare({ ...settings, side: 'white' })
          void reload()
          return
        }
        setGame(next)
        // Another tab may have set up a different game.
        if (next.id !== game.id) setSettings(settingsOf(next))
        // The results at each rating come with the next read.
        if (next.phase === 'finished') void reload()
      }}
      onSessionFailure={onSessionFailure}
    />
  )
}

function Result({ game, onNext }: { game: BotGame; onNext: () => void }) {
  return (
    <section className={styles.panel} aria-labelledby="play-result-title">
      <h2 id="play-result-title">Game over</h2>
      <p className={styles.result} role="status">{resultText(game)}</p>
      <div className={styles.actions}>
        <button className={styles.primaryButton} type="button" onClick={onNext}>New game</button>
        {game.storedGameId !== null && (
          <Link className={styles.secondaryButton} to={routePath(gameReviewHref({ source: 'bot', id: game.storedGameId }))}>
            Open the game
          </Link>
        )}
      </div>
    </section>
  )
}

/** The last game's rating, time and openings, so a streak goes on; the owner starts as White. */
function firstSettings({ game, repertoires, choices }: BotHome): GameSettings {
  if (game === null) return { rating: choices.standardRating, minutes: choices.standardMinutes, side: 'white', openings: [] }
  if (game.phase !== 'finished' && ownerHasMoved(game)) return settingsOf(game)
  const openings = game.openings.filter((opening) =>
    opening.repertoireId === null || repertoires.some((repertoire) => repertoire.id === opening.repertoireId))
  return { ...settingsOf(game), side: game.phase === 'finished' || game.openings.length > 0 ? 'white' : game.ownerSide, openings }
}

function settingsOf({ rating, minutes, ownerSide, openings }: BotGame): GameSettings {
  return { rating, minutes, side: ownerSide, openings }
}
