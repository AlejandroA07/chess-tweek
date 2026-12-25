// What a Games list shows instead of games: none stored, or not read yet. Moved from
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

/** The library before its first read, as one line. */
export function LibraryMessage({ libraryRef, title }: { libraryRef: RefObject<HTMLElement | null>; title: string }) {
  return (
    <section ref={libraryRef} className={styles.library} tabIndex={-1}>
      <div className={styles.message}>
        <h3>{title}</h3>
      </div>
    </section>
  )
}
