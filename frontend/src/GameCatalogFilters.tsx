import { useId, type ReactNode } from 'react'
import styles from './GameCatalogFilters.module.css'
import { activeFilterCount, EMPTY_CATALOG_FILTERS, type CatalogFilters } from './gameCatalog'

/**
 * The Games filters: a Filter button that shows the fields, an Analyzed only toggle beside it,
 * and, under the fields, the selection tools the library passes in as children. A list's own
 * condition (its site, or analyzed games) is its baseline: its field is hidden, and it is not
 * counted as a filter that is on.
 */
export function GameCatalogFilters({
  filters,
  baseline = EMPTY_CATALOG_FILTERS,
  open,
  onOpenChange,
  onChange,
  onClear,
  children,
}: {
  filters: CatalogFilters
  /** The list's own condition, which these filters cannot change. */
  baseline?: CatalogFilters
  /** Whether the fields are shown; the library keeps it so a reload does not close them. */
  open: boolean
  onOpenChange: (open: boolean) => void
  onChange: (filters: CatalogFilters) => void
  onClear: () => void
  /** Selection tools, shown under the fields; the library passes them only when they apply. */
  children?: ReactNode
}) {
  const fieldsId = useId()
  const count = activeFilterCount(filters) - activeFilterCount(baseline)
  const siteFixed = baseline.source !== ''
  const analysisFixed = baseline.analysis !== ''
  const clearable = count > 0 || filters.sort !== 'newest'
  const analyzedOnly = filters.analysis === 'analyzed'
  const update = <Key extends keyof CatalogFilters>(key: Key, value: CatalogFilters[Key]) => {
    onChange({ ...filters, [key]: value })
  }

  return (
    <section className={styles.filters} aria-label="Game filters">
      <div className={styles.bar}>
        <button
          type="button"
          className={styles.filterButton}
          aria-expanded={open}
          aria-controls={fieldsId}
          onClick={() => onOpenChange(!open)}
        >
          <span>Filter</span>
          {count > 0 && <>{' '}<span className={styles.count}>{count} on</span></>}
        </button>
        {!analysisFixed && (
          <button
            type="button"
            className={styles.toggle}
            aria-pressed={analyzedOnly}
            onClick={() => update('analysis', analyzedOnly ? '' : 'analyzed')}
          >
            Analyzed only
          </button>
        )}
        {clearable && (
          <button type="button" className={styles.clear} onClick={onClear}>Clear filters</button>
        )}
        {/* Says how many filters are on when that changes, for assistive technology. */}
        <span className={styles.visuallyHidden} role="status">
          {count === 0 ? 'No filters on' : `${count} ${count === 1 ? 'filter' : 'filters'} on`}
        </span>
      </div>

      {(open || children) && (
        <div className={styles.panel}>
          {open && (
            <div id={fieldsId} className={styles.fields}>
              {!siteFixed && (
                <label>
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
              )}

              <label>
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

              <label>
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

              <label>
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

              {!analysisFixed && (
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
              )}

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

              <label className={styles.wide}>
                <span>Opening</span>
                <input
                  type="search"
                  list="opening-filter-options"
                  maxLength={80}
                  placeholder="ECO or opening name"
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

              <label>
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
          )}
          {children && <div className={styles.selection}>{children}</div>}
        </div>
      )}
    </section>
  )
}
