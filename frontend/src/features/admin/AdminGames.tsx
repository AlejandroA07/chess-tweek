import { useRef, useState } from 'react'
import styles from './AdminChessCom.module.css'
import { GameRetrievalPanel } from '../games/GameRetrievalPanel'
import { NeedsPiece } from '../../shared/ui/NeedsPiece'
import type { RetrievalSite } from '../games/gameRetrieval'

/**
 * Settings' "Get games" section: the one place games are fetched from Lichess and Chess.com.
 * Chess.com import needs no Lichess, so without the connection only the Lichess part gives way
 * to the line saying what it needs (owner decision 22).
 */
export function AdminGames({
  lichessUsername,
  onSessionFailure,
}: {
  /** The connected Lichess account's username, or null when Lichess is not connected. */
  lichessUsername: string | null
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
      {lichessUsername === null && <NeedsPiece piece="lichess" feature="Getting Lichess games" onSettings />}
      <div className={styles.actions}>
        {lichessUsername !== null && (
          <button ref={lichessTrigger} className={styles.primaryButton} type="button" onClick={() => setSite('lichess')}>
            Get Lichess Games
          </button>
        )}
        <button ref={chesscomTrigger} className={styles.primaryButton} type="button" onClick={() => setSite('chesscom')}>
          Get Chess.com Games
        </button>
      </div>
      {site === 'lichess' && lichessUsername !== null && (
        <GameRetrievalPanel
          key="lichess"
          site="lichess"
          lichessUsername={lichessUsername}
          onClose={close}
          onComplete={() => undefined}
          onSessionFailure={onSessionFailure}
        />
      )}
      {site === 'chesscom' && (
        <GameRetrievalPanel
          key="chesscom"
          site="chesscom"
          // Chess.com's panel reads the saved Chess.com username; it never uses this one.
          lichessUsername=""
          onClose={close}
          onComplete={() => undefined}
          onSessionFailure={onSessionFailure}
        />
      )}
    </section>
  )
}
