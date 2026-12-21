// What a Games list shows instead of games: none stored, or no connection. Moved from
// GamesLibrary.tsx.
import type { RefObject } from 'react'
import { Link } from 'react-router'
import styles from './GamesLibrary.module.css'
import { gameCountText, type GameList } from './gameLists'
import { routePath } from '../../shared/ui/routePath'

/** No games in this list yet, with where to get some. */
export function EmptyCatalog({
  libraryRef,
  noun,
  empty,
}: {
  libraryRef: RefObject<HTMLElement | null>
  noun: string
  empty: GameList['empty']
}) {
  return (
    <section ref={libraryRef} className={styles.library} tabIndex={-1}>
      <div className={styles.message}>
        <h3>{gameCountText(0, noun)}</h3>
        <p>{empty.text}</p>
        <Link to={routePath(empty.href)}>{empty.action}</Link>
      </div>
    </section>
  )
}

/** The connection is being checked, or is missing; the latter two link to the Dashboard. */
export function ConnectionMessage({
  libraryRef,
  title,
  description,
}: {
  libraryRef: RefObject<HTMLElement | null>
  title: string
  description?: string
}) {
  return (
    <section ref={libraryRef} className={styles.library} tabIndex={-1}>
      <div className={styles.message}>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
        {(title.startsWith('Connect') || title.startsWith('Lichess')) && (
          <Link to="/dashboard">Open Dashboard</Link>
        )}
      </div>
    </section>
  )
}
