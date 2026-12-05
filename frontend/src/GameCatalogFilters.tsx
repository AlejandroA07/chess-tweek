import { useId, type ReactNode } from 'react'
import styles from './GameCatalogFilters.module.css'
import { activeFilterCount, type CatalogFilters } from './gameCatalog'

/**
 * The Games filters, as one panel: a row of compact choices (site, result, color, speed), the
 * Analyzed only toggle, More filters, and the order; the other fields under More filters; and a
 * footer with the filter status and the selection tools the library passes in as children.
 */
export function GameCatalogFilters({
  filters,
  open,
  onOpenChange,
  onChange,
  onClear,
  children,
}: {
  filters: CatalogFilters
  /** Whether More filters is open; the library keeps it so a reload does not close it. */
  open: boolean
  onOpenChange: (open: boolean) => void
  onChange: (filters: CatalogFilters) => void
  onClear: () => void
  /** Selection tools, shown in the footer; the library passes them only when they apply. */
  children?: ReactNode
}) {
  const moreId = useId()
  const count = activeFilterCount(filters)
  const clearable = count > 0 || filters.sort !== 'newest'
  const analyzedOnly = filters.analysis === 'analyzed'
  const update = <Key extends keyof CatalogFilters>(key: Key, value: CatalogFilters[Key]) => {
    onChange({ ...filters, [key]: value })
  }

  return (
    <section className={styles.filters} aria-label="Game filters">
      <div className={styles.quick}>
        <label className={styles.pill}>
          <span>Site</span>
          <select
            value={filters.source}
            onChange={(event) => update('source', event.target.value as CatalogFilters['source'])}
          >
            <option value="">All sites</option>
            <option value="lichess">Lichess</option>
            <option value="chesscom">Chess.com</option>
          </select>
        </label>

        <label className={styles.pill}>
          <span>Result</span>
          <select
            value={filters.result}
            onChange={(event) => update('result', event.target.value as CatalogFilters['result'])}
          >
            <option value="">All results</option>
            <option value="win">Wins</option>
            <option value="loss">Losses</option>
            <option value="draw">Draws</option>
          </select>
        </label>

        <label className={styles.pill}>
          <span>Color</span>
          <select
            value={filters.color}
            onChange={(event) => update('color', event.target.value as CatalogFilters['color'])}
          >
            <option value="">All colors</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
        </label>

        <label className={`${styles.pill} ${styles.widePill}`}>
          <span>Speed</span>
          <select
            value={filters.speed}
            onChange={(event) => update('speed', event.target.value as CatalogFilters['speed'])}
          >
            <option value="">All speeds</option>
            <option value="ultraBullet">UltraBullet</option>
            <option value="bullet">Bullet</option>
            <option value="blitz">Blitz</option>
            <option value="rapid">Rapid</option>
            <option value="classical">Classical</option>
            <option value="correspondence">Correspondence (Daily on Chess.com)</option>
          </select>
        </label>

        <button
          type="button"
          className={styles.toggle}
          aria-pressed={analyzedOnly}
          onClick={() => update('analysis', analyzedOnly ? '' : 'analyzed')}
        >
          Analyzed only
        </button>

        <button
          type="button"
          className={styles.more}
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => onOpenChange(!open)}
        >
          <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" />
          </svg>
          More filters
        </button>

        <label className={`${styles.pill} ${styles.sortPill}`}>
          <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4" />
          </svg>
          <span>Sort games</span>
          <select
            value={filters.sort}
            onChange={(event) => update('sort', event.target.value as CatalogFilters['sort'])}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>

      {open && (
        <div id={moreId} className={styles.moreFields}>
          <label>
            <span>Analysis</span>
            <select
              value={filters.analysis === 'eligible' ? '' : filters.analysis}
              onChange={(event) => update(
                'analysis', event.target.value as CatalogFilters['analysis'],
              )}
            >
              <option value="">All games</option>
              <option value="analyzed">Analyzed</option>
              <option value="not_analyzed">Not analyzed yet</option>
            </select>
          </label>

          <label>
            <span>Opponent type</span>
            <select
              value={filters.opponent}
              onChange={(event) => update(
                'opponent', event.target.value as CatalogFilters['opponent'],
              )}
            >
              <option value="">All opponents</option>
              <option value="human">Human</option>
              <option value="lichess_ai">Lichess AI</option>
              <option value="bot">Bot</option>
              <option value="anonymous">Anonymous</option>
            </select>
          </label>

          <label className={styles.search}>
            <span>Opening</span>
            <input
              type="search"
              list="opening-filter-options"
              maxLength={80}
              placeholder="Opening name or ECO…"
              value={filters.opening}
              onChange={(event) => update('opening', event.target.value)}
            />
            <datalist id="opening-filter-options" />
          </label>

          <label>
            <span>Games from</span>
            <input
              type="date"
              min="2000-01-01"
              max={filters.to || '2100-12-31'}
              value={filters.from}
              onChange={(event) => update('from', event.target.value)}
            />
          </label>

          <label>
            <span>Games to</span>
            <input
              type="date"
              min={filters.from || '2000-01-01'}
              max="2100-12-31"
              value={filters.to}
              onChange={(event) => update('to', event.target.value)}
            />
          </label>
        </div>
      )}

      <div className={styles.footer}>
        <p className={styles.status} aria-live="polite">
          {count === 0
            ? 'No active filters — showing all games'
            : `${count} ${count === 1 ? 'filter' : 'filters'} on`}
          {clearable && (
            <button type="button" className={styles.clear} onClick={onClear}>Clear filters</button>
          )}
        </p>
        {children}
      </div>
    </section>
  )
}
