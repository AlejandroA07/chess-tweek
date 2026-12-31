import { Link } from 'react-router'
import styles from './CornerLink.module.css'
import { routePath } from './routePath'

/** The way back from a page that is one board: an arrow in the page's margin (owner request, 2026-12-27). */
export function CornerLink({ href, label }: { href: string; label: string }) {
  return (
    <Link className={styles.cornerLink} to={routePath(href)} title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5M12 5l-7 7 7 7" />
      </svg>
    </Link>
  )
}
