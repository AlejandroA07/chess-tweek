import { useRef, useState } from 'react'
import styles from './AdminChessCom.module.css'
import { GameRetrievalPanel } from './GameRetrievalPanel'
import type { RetrievalSite } from './gameRetrieval'

/** Admin's "Get games" section: the one place games are fetched from Lichess and Chess.com. */
export function AdminGames({
  lichessUsername,
  onSessionFailure,
}: {
  lichessUsername: string
  onSessionFailure: (failure: 'not_connected') => void
}) {
  const [site, setSite] = useState<RetrievalSite | null>(null)
  const lichessTrigger = useRef<HTMLButtonElement | null>(null)
  const chesscomTrigger = useRef<HTMLButtonElement | null>(null)

  const close = () => {
    const closing = site
    setSite(null)
    if (closing === 'lichess') lichessTrigger.current?.focus()
    if (closing === 'chesscom') chesscomTrigger.current?.focus()
  }

  return (
    <section className={styles.panel} aria-labelledby="get-games-title">
      <p className={styles.eyebrow}>Game sources</p>
      <h2 id="get-games-title">Get games</h2>
      <p className={styles.muted}>
        Finished games are stored on this Mac and appear under Games.
      </p>
      <div className={styles.actions}>
        <button ref={lichessTrigger} className={styles.primaryButton} type="button" onClick={() => setSite('lichess')}>
          Get Lichess Games
        </button>
        <button ref={chesscomTrigger} className={styles.primaryButton} type="button" onClick={() => setSite('chesscom')}>
          Get Chess.com Games
        </button>
      </div>
      {site !== null && (
        <GameRetrievalPanel
          key={site}
          site={site}
          lichessUsername={lichessUsername}
          onClose={close}
          onComplete={() => undefined}
          onSessionFailure={onSessionFailure}
        />
      )}
    </section>
  )
}
