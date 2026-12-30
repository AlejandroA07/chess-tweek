// Play against Stockfish: a clean game against Stockfish at a chosen rating (docs/specs/bot-games.md).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { routePath } from '../../shared/ui/routePath'
import { gameReviewHref } from '../games/gameRef'
import { loadBotGames, ownerHasMoved, playFailureText, PlayRequestError, startBotGame, type BotGame, type BotHome, type GameSettings } from './playApi'
import { BoardIcon } from './GuidedGame'
import { PlayArea } from './PlayArea'
import { PlayBoard } from './PlayBoard'
import { PlaySetup, PlayStanding } from './PlaySetup'
import { resultText } from './playText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { useStoredSwitch } from '../../shared/ui/useStoredSwitch'
import { THINKING_HOME } from './trainingRoutes'
import styles from './ThinkingPractice.module.css'

/** One board: before a game, during it, and once it has ended. */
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
  // The game on the board; none while its settings are chosen. One the owner had not moved in when
  // they left is dropped, and so is one that was over.
  const [game, setGame] = useState<BotGame | null>(() => underWay(home.game))
  const [settings, setSettings] = useState<GameSettings>(() => firstSettings(home))
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [movesOn, setMovesOn] = useStoredSwitch(COMMON_MOVES_KEY, false)

  const show = (next: BotGame) => {
    setGame(next)
    setSettings(settingsOf(next))
  }
  const start = async () => {
    setStarting(true)
    setError(null)
    try {
      show(await startBotGame(settings))
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      // Another tab began a game: go on with that one.
      const other = failure instanceof PlayRequestError && failure.code === 'in_progress'
        ? await loadBotGames().then((now) => underWay(now.game), () => null) : null
      if (other === null) setError(playFailureText(failure, 'The game could not be started.'))
      else show(other)
    } finally {
      setStarting(false)
    }
  }
  /** Back to the choices, as they were for the last game; the owner starts as White. */
  const chooseAgain = () => {
    setGame(null)
    setSettings({ ...settings, side: 'white' })
  }

  if (game === null) {
    return (
      <PlaySetup home={home} settings={settings} starting={starting} error={error} movesOn={movesOn} onMovesOn={setMovesOn}
        onChange={setSettings} onPlay={() => void start()} />
    )
  }
  return (
    <PlayBoard
      key={game.id}
      game={game}
      left={game.phase === 'finished' ? <Result game={game} onNext={chooseAgain} /> : null}
      right={(ownerMs, running) => <PlayStanding home={home} game={game} ownerMs={ownerMs} running={running} />}
      ownerRating={home.choices.standardRating}
      movesOn={movesOn}
      onMovesOn={setMovesOn}
      onGame={(next) => {
        if (next === null) {
          // Aborted: its board goes at once, so a late answer about it changes nothing. The streak
          // may have ended.
          chooseAgain()
          void reload()
          return
        }
        // Another tab may have started a different game.
        if (next.id !== game.id) show(next)
        else setGame(next)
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

function underWay(game: BotGame | null) {
  return game !== null && game.phase !== 'finished' && ownerHasMoved(game) ? game : null
}

/** The last game's mode, rating, minutes and openings, so a streak goes on. The timer starts turned off. */
function firstSettings({ game, repertoires, choices }: BotHome): GameSettings {
  if (game === null) {
    return { casual: false, rating: choices.standardRating, minutes: choices.standardMinutes, timed: false, side: 'white', openings: [] }
  }
  if (underWay(game) !== null) return settingsOf(game)
  const openings = game.openings.filter((opening) =>
    opening.repertoireId === null || repertoires.some((repertoire) => repertoire.id === opening.repertoireId))
  return { ...settingsOf(game), timed: false, side: 'white', openings }
}

function settingsOf({ casual, rating, minutes, timed, ownerSide, openings }: BotGame): GameSettings {
  return { casual, rating, minutes, timed, side: ownerSide, openings }
}
