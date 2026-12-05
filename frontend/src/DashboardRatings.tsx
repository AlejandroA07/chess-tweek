import { useEffect, useState } from 'react'
import styles from './DashboardRatings.module.css'
import { RatingContextRequestError, requestRatingContext } from './ratingContext'

type ChessComRapid = { kind: 'loading' } | { kind: 'ready'; rating: number | null } | { kind: 'failed' }

/**
 * The Dashboard's ratings: the Lichess Rapid rating from the account, and beside it the latest
 * Chess.com Rapid rating from the stored Chess.com games, each in a small box.
 */
export function DashboardRatings({
  lichessRapid,
  onSessionFailure,
}: {
  lichessRapid: number | null
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const [chessCom, setChessCom] = useState<ChessComRapid>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    requestRatingContext(controller.signal, 'chesscom')
      .then((context) => {
        const points = context.ratings.find((rating) => rating.speed === 'rapid')?.points ?? []
        setChessCom({ kind: 'ready', rating: points.length > 0 ? points[points.length - 1].rating : null })
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (error instanceof RatingContextRequestError &&
            (error.failure === 'not_connected' || error.failure === 'session_unavailable')) {
          onSessionFailure(error.failure)
        }
        setChessCom({ kind: 'failed' })
      })
    return () => controller.abort()
  }, [onSessionFailure])

  return (
    <section className={styles.ratings} aria-label="Ratings">
      <RatingBox site="Lichess" value={ratingText(lichessRapid)} />
      <RatingBox
        site="Chess.com"
        value={chessCom.kind === 'loading' ? 'Loading…'
          : chessCom.kind === 'failed' ? 'Could not be loaded'
            : ratingText(chessCom.rating)}
      />
    </section>
  )
}

function RatingBox({ site, value }: { site: string; value: string }) {
  return (
    <article className={styles.box} aria-label={`${site} Rapid rating`}>
      <h2>{site}</h2>
      <p className={styles.speed}>Rapid</p>
      <p className={styles.rating}>{value}</p>
    </article>
  )
}

function ratingText(rating: number | null) {
  return rating === null ? 'Not rated' : rating.toLocaleString('en-US')
}
