// Play against Stockfish: a clean game against Stockfish at a chosen rating (docs/specs/bot-games.md).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { routePath } from '../../shared/ui/routePath'
import { gameReviewHref } from '../games/gameRef'
import { loadBotGames, playFailureText, startBotGame, type BotGame, type BotHome, type GameSettings } from './playApi'
import { BoardIcon } from './GuidedGame'
import { PlayArea, StillBoard } from './PlayArea'
import { PlayBoard } from './PlayBoard'
import { PlaySetup } from './PlaySetup'
import { resultText, streakText } from './playText'
import { ratingText } from './botRatings'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { THINKING_HOME } from './trainingRoutes'
import styles from './ThinkingPractice.module.css'

/** The setup, the game being played, or the result of the game that just ended. */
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

function PlayScreen({ home, reload, onSessionFailure }: {
  home: BotHome
  reload: () => Promise<unknown>
  onSessionFailure: SessionFailure
}) {
  // The game on the board; a finished one shows its result until the owner goes on.
  const [game, setGame] = useState<BotGame | null>(home.game?.phase === 'finished' ? null : home.game)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async (settings: GameSettings) => {
    setStarting(true)
    setError(null)
    try {
      setGame(await startBotGame(settings))
    } catch (failure) {
      if (!reportSessionFailure(failure, onSessionFailure)) {
        setError(playFailureText(failure, 'The game could not be started.'))
      }
    } finally {
      setStarting(false)
    }
  }

  if (game !== null && game.phase !== 'finished') {
    return (
      <PlayBoard
        key={game.id}
        game={game}
        onGame={(next) => {
          setGame(next)
          // The results at each rating, and the settings to start from, come with the next read.
          if (next === null || next.phase === 'finished') void reload()
        }}
        onSessionFailure={onSessionFailure}
      />
    )
  }
  if (game !== null) {
    const rating = home.ratings.find((entry) => entry.rating === game.rating)
    return (
      <PlayArea
        label="The finished game"
        board={(
          <StillBoard label={`The last position. You played ${game.ownerSide}.`} fen={game.fen}
            orientation={game.ownerSide} lastMove={game.lastMove} />
        )}
        right={(
          <section className={styles.panel} aria-labelledby="play-result-title">
            <h2 id="play-result-title">Game over</h2>
            <p className={styles.result} role="status">{resultText(game)}</p>
            {/* The results are read again once the game has ended. */}
            {home.game?.id === game.id && home.game.phase === 'finished' && (
              <p>{ratingText(game.rating)}: {streakText(rating, home.choices.winsToBeat)}.</p>
            )}
            <div className={styles.actions}>
              {game.storedGameId !== null && (
                <Link className={styles.primaryButton} to={routePath(gameReviewHref({ source: 'bot', id: game.storedGameId }))}>
                  Open the game
                </Link>
              )}
              <button className={styles.secondaryButton} type="button" disabled={starting} onClick={() => void start(game)}>
                {starting ? 'Starting…' : 'Play again'}
              </button>
              <button className={styles.textButton} type="button" disabled={starting} onClick={() => { setGame(null); setError(null) }}>
                Change the settings
              </button>
            </div>
            {error !== null && <p className={styles.error} role="alert">{error}</p>}
          </section>
        )}
      />
    )
  }
  return <PlaySetup home={home} starting={starting} error={error} onStart={(settings) => void start(settings)} />
}
