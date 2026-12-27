// The header: the brand, the destinations with their sub-menus, and the compact menu toggle.
// Moved from App.tsx; its links are React Router links to the same hash addresses.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import styles from './App.module.css'
import { NavIcon } from './NavIcon'
import { DASHBOARD, GAMES_SECTIONS, navigation, TRAINING_SECTIONS } from './navigation'
import { reviewRoute } from './pages/GamesPage'
import { thinkingRoute } from '../features/practice/trainingRoutes'
import { PUZZLE_SECTIONS, puzzleRoute } from '../features/puzzles/puzzleRoutes'
import { MY_OPENINGS, OPENINGS_SECTIONS, parseOpeningCardRoute } from '../features/openings/openingsRoutes'
import { parseExplorerRoute } from '../features/openings/explorerRoutes'
import { parseRepertoireRoute, REPERTOIRES } from '../features/openings/repertoireRoutes'
import { routePath } from '../shared/ui/routePath'

/** `section` is the current page's destination; `hash` the address, `#/…`. */
export function AppHeader({ section, hash }: { section: string; hash: string }) {
  const [navigationOpen, setNavigationOpen] = useState(false)
  // The header item whose sub-menu is open: hovered, or holding keyboard focus.
  // Keyed by the item's address.
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  // After Escape, focus returns to the item without reopening its menu until focus leaves it.
  const escapedMenu = useRef<string | null>(null)
  // A tap that found its item's sub-menu closed opens it instead of following the link.
  const tapOpensMenu = useRef(false)
  const primaryNavigation = useRef<HTMLElement | null>(null)

  // A tap or click outside the header menu closes an open sub-menu (touch has no mouse leave).
  useEffect(() => {
    if (openMenu === null) return
    const closeOutside = (event: PointerEvent) => {
      if (!primaryNavigation.current?.contains(event.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [openMenu])
  // Choosing any address closes the compact menu and an open sub-menu.
  const [shownHash, setShownHash] = useState(hash)
  if (shownHash !== hash) {
    setShownHash(hash)
    setNavigationOpen(false)
    setOpenMenu(null)
  }

  const reviewGame = reviewRoute(hash)
  const thinkingView = thinkingRoute(hash)
  const puzzleView = puzzleRoute(hash)
  const explorerView = parseExplorerRoute(hash)
  const repertoireView = parseRepertoireRoute(hash)
  const submenus: Record<string, { label: string; href: string | null; current: boolean }[]> = {
    '#/training': TRAINING_SECTIONS.map(({ label, href, kinds }) => ({
      label,
      href,
      current: section === '#/training' &&
        (thinkingView === null ? kinds.length === 0 : kinds.includes(thinkingView.kind)),
    })),
    '#/games': GAMES_SECTIONS.map((entry) => ({
      ...entry,
      current: reviewGame === null && entry.href === hash,
    })),
    '#/puzzles': PUZZLE_SECTIONS.map((entry) => ({
      ...entry,
      current: puzzleView !== null && entry.href === hash,
    })),
    // Every explorer position is the Explorer page.
    '#/openings': OPENINGS_SECTIONS.map((entry) => ({
      ...entry,
      current: entry.href === hash || (explorerView !== null && entry.href === '#/openings/explore') ||
        (repertoireView !== null && entry.href === REPERTOIRES) ||
        (parseOpeningCardRoute(hash) !== null && entry.href === MY_OPENINGS),
    })),
  }

  return (
      <header className={styles.appHeader}>
        <Link
          className={styles.brand}
          to={routePath(DASHBOARD)}
          aria-label="Chess Tweek Dashboard"
          onClick={() => setNavigationOpen(false)}
        >
          <span className={styles.brandMark} aria-hidden="true">
            CT
          </span>
          <span>
            <strong>Chess Tweek</strong>
            <small>Analysis Studio</small>
          </span>
        </Link>

        <button
          className={styles.navigationToggle}
          type="button"
          aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'}
          aria-controls="primary-navigation"
          aria-expanded={navigationOpen}
          onClick={() => setNavigationOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={navigationOpen ? 'M5 5l14 14M19 5 5 19' : 'M4 7h16M4 12h16M4 17h16'} />
          </svg>
        </button>

        <nav
          ref={primaryNavigation}
          id="primary-navigation"
          className={styles.navigation}
          aria-label="Primary"
          data-open={navigationOpen}
        >
          <ul className={styles.navList}>
            {navigation.map((item) => {
              const sections = submenus[item.href] as (typeof submenus)[string] | undefined
              const current = item.href === section
              // A sub-menu shows while the item is hovered or holds focus, and in the compact menu.
              const expanded = sections !== undefined && (openMenu === item.href || navigationOpen)
              return (
                <li
                  key={item.href}
                  className={styles.navItem}
                  onMouseEnter={sections && (() => setOpenMenu(item.href))}
                  onMouseLeave={sections && (() => setOpenMenu(null))}
                  onFocus={sections && (() => {
                    if (escapedMenu.current !== item.href) setOpenMenu(item.href)
                  })}
                  onBlur={sections && ((event) => {
                    if (event.currentTarget.contains(event.relatedTarget)) return
                    escapedMenu.current = null
                    setOpenMenu(null)
                  })}
                  onKeyDown={sections && ((event) => {
                    if (event.key !== 'Escape' || openMenu !== item.href) return
                    escapedMenu.current = item.href
                    setOpenMenu(null)
                    event.currentTarget.querySelector('a')?.focus()
                  })}
                >
                  <Link
                    className={styles.navLink}
                    to={routePath(item.link ?? item.href)}
                    aria-current={current ? (sections !== undefined ? 'true' : 'page') : undefined}
                    aria-expanded={sections === undefined ? undefined : expanded}
                    onPointerDown={sections && ((event) => {
                      tapOpensMenu.current = event.pointerType === 'touch' && openMenu !== item.href && !navigationOpen
                    })}
                    onClick={(event) => {
                      if (sections && tapOpensMenu.current) {
                        // On touch there is no hover: the first tap shows the sections.
                        tapOpensMenu.current = false
                        event.preventDefault()
                        setOpenMenu(item.href)
                        return
                      }
                      setNavigationOpen(false)
                    }}
                  >
                    <NavIcon name={item.icon} />
                    <span>{item.label}</span>
                    {sections && <span className={styles.chevron} aria-hidden="true" />}
                  </Link>
                  {sections && expanded && (
                    <ul className={styles.subNavigation} aria-label={item.label}>
                      {sections.map((entry) => (
                        <li key={entry.label}>
                          {entry.href === null ? (
                            <span className={styles.subNavPlanned}>
                              {entry.label} <small>Planned</small>
                            </span>
                          ) : (
                            <Link
                              className={styles.subNavLink}
                              to={routePath(entry.href)}
                              aria-current={entry.current ? 'page' : undefined}
                              onClick={() => {
                                setNavigationOpen(false)
                                setOpenMenu(null)
                              }}
                            >
                              {entry.label}
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>
      </header>
  )
}
