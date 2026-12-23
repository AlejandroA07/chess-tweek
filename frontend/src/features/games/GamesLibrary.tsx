import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import styles from './GamesLibrary.module.css'
import { GameAnalysisPanel } from './GameAnalysisPanel'
import { GameCatalogFilters } from './GameCatalogFilters'
import { gameCountText, gameList, type GameListKey } from './gameLists'
import { CatalogRequestError, activeFilterCount, CATALOG_PAGE_SIZE, requestCatalog, type CatalogFilters, type CatalogGame } from './gameCatalog'
import { jobGame, type AnalysisJob, type AnalysisPerspective } from './analysis'
import { gameKey } from './gameRef'
import { useGameAnalysis } from './useGameAnalysis'
import { GameCard } from './GameCard'
import { ConnectionMessage, EmptyCatalog } from './GamesLibraryMessages'
import { SelectionTools, useGameSelection } from './GameSelection'
import { useFavoriteStars } from './useFavoriteStars'

type CatalogState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; total: number; games: CatalogGame[]; nextOffset: number }
  | { kind: 'not-connected' }
  | { kind: 'session-unavailable' }
  | { kind: 'error' }

type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'

/** One Games list: all stored games, one site's, the analyzed ones, or the favorites. */
type LibraryProps = {
  list: GameListKey
  accountId: string | null
  connectionState: ConnectionState
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}

/**
 * The stored games under a hidden second-level heading: the page title is the only visible heading
 * above the library, whose messages and cards use third-level headings, and the outline should
 * not skip a level.
 */
export function GamesLibrary(props: LibraryProps) {
  return <>
    <h2 className={styles.visuallyHidden}>Stored games</h2>
    <Library {...props} />
  </>
}

function Library({
  list: listKey,
  accountId,
  connectionState,
  onSessionFailure,
}: LibraryProps) {
  // The list as last loaded, and the request it was loaded for.
  const [stored, setCatalog] = useState<CatalogState>({ kind: 'idle' })
  const [storedFor, setStoredFor] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderError, setOlderError] = useState(false)
  const list = gameList(listKey)
  const baseline = list.baseline
  const [filters, setFilters] = useState<CatalogFilters>(baseline)
  // The request the shown list belongs to: the account, the filters, and the refresh count.
  // A list loaded for an earlier request shows as loading until the current one answers.
  const catalogRequest = accountId === null ? null : JSON.stringify([accountId, filters, refreshKey])
  const catalog = useMemo<CatalogState>(() => catalogRequest === null
    ? { kind: 'idle' }
    : storedFor === catalogRequest ? stored : { kind: 'loading' }, [catalogRequest, storedFor, stored])
  const [olderFor, setOlderFor] = useState(catalogRequest)
  if (olderFor !== catalogRequest) {
    // Loading an older page belongs to the list it was asked for.
    setOlderFor(catalogRequest)
    setLoadingOlder(false)
    setOlderError(false)
  }
  const [filtersOpen, setFiltersOpen] = useState(false)
  const olderRequest = useRef<AbortController | null>(null)
  const libraryRef = useRef<HTMLElement | null>(null)
  const countRef = useRef<HTMLParagraphElement | null>(null)
  const focusTarget = useRef<'library' | 'count' | null>(null)
  const [lastAnalysisRequest, setLastAnalysisRequest] = useState<{
    gameKey: string
    perspective: AnalysisPerspective
    opponentName: string
  } | null>(null)

  const {
    selection, selectedCount, gameIsSelected, toggleGameSelection, clearSelection, selectAllFiltered,
    selectionLoading, selectionError, selectionEmpty,
  } = useGameSelection(filters, onSessionFailure)
  // On Favorite Games, an unstarred game leaves the list at once. The next page then starts one
  // game earlier, because the stored list shrank by one.
  const { favorites, favoritesFailed, favoriteMessage, starring, toggleFavorite } = useFavoriteStars({
    connectionState,
    onSessionFailure,
    onUnstarred: (key) => {
      if (!baseline.favorite) return
      setCatalog((current) => current.kind === 'ready'
        ? {
            ...current,
            total: current.total - 1,
            games: current.games.filter((shown) => gameKey(shown) !== key),
            nextOffset: current.nextOffset - 1,
          }
        : current)
    },
  })

  const refreshRequest = useRef<AbortController | null>(null)
  const loadedGameCount = useRef(0)
  useEffect(() => {
    loadedGameCount.current = catalog.kind === 'ready' ? catalog.games.length : 0
  }, [catalog])

  /**
   * Re-reads every loaded page and updates matching cards in place, so cards from older pages
   * keep their place. A filter change or unmount aborts it.
   */
  const refreshAnalyzedCards = useCallback(() => {
    const loaded = loadedGameCount.current
    if (loaded === 0) return
    refreshRequest.current?.abort()
    const controller = new AbortController()
    refreshRequest.current = controller
    const offsets = Array.from({ length: Math.ceil(loaded / CATALOG_PAGE_SIZE) }, (_, page) =>
      page * CATALOG_PAGE_SIZE)
    Promise.all(offsets.map((offset) => requestCatalog(offset, controller.signal, filters)))
      .then((pages) => {
        if (controller.signal.aborted) return
        const updated = new Map(pages.flatMap((page) => page.games).map((game) => [gameKey(game), game]))
        setCatalog((current) => current.kind === 'ready'
          ? { ...current, games: current.games.map((game) => updated.get(gameKey(game)) ?? game) }
          : current)
      })
      .catch(() => {
        // The cards keep their previous status; the next library load shows the saved result.
      })
  }, [filters])

  const analysis = useGameAnalysis({
    enabled: accountId !== null,
    onCompleted: refreshAnalyzedCards,
    onSessionFailure,
  })
  const analysisLocked = analysis.starting || analysis.job?.state === 'running'

  const startGameAnalysis = (game: CatalogGame, perspective: AnalysisPerspective) => {
    setLastAnalysisRequest({
      gameKey: gameKey(game),
      perspective,
      opponentName: game.opponent.name,
    })
    analysis.start(game, perspective)
  }

  const retryAnalysis = () => {
    const job = analysis.job
    if (job !== null) analysis.start(jobGame(job), job.perspective)
  }

  const analyzedOpponentName = (job: AnalysisJob | null) => {
    if (job === null) return null
    const shown = catalog.kind === 'ready'
      ? catalog.games.find((game) => gameKey(game) === gameKey(jobGame(job)))
      : undefined
    if (shown) return shown.opponent.name
    const last = lastAnalysisRequest
    return last !== null && last.gameKey === gameKey(jobGame(job)) ? last.opponentName : null
  }

  const changeFilters = (next: CatalogFilters) => {
    clearSelection()
    setFilters(next)
  }

  // The selection tools appear once a game is selected or a filter narrows the games, and stay
  // while a selection request runs or reports its outcome.
  const narrowed = hasNarrowingFilters(filters, baseline)
  const selectionToolsShown = selectedCount > 0 || narrowed
    || selectionLoading || selectionError || selectionEmpty

  // Every view of the library renders the same filters and selection tools, so neither flickers
  // away while the catalog reloads.
  const filterControls = () => (
    <GameCatalogFilters
      filters={filters}
      baseline={baseline}
      open={filtersOpen}
      onOpenChange={setFiltersOpen}
      onChange={changeFilters}
      onClear={() => changeFilters(baseline)}
    >
      {selectionToolsShown ? (
        <SelectionTools
          selectedCount={selectedCount}
          loading={selectionLoading}
          error={selectionError}
          empty={selectionEmpty}
          onSelectAll={() => void selectAllFiltered()}
          onClear={clearSelection}
        />
      ) : null}
    </GameCatalogFilters>
  )

  useEffect(() => {
    if (catalogRequest === null) return

    const controller = new AbortController()
    let ignore = false
    olderRequest.current?.abort()
    refreshRequest.current?.abort()

    void requestCatalog(0, controller.signal, filters)
      .then((response) => {
        if (!ignore) {
          setStoredFor(catalogRequest)
          setCatalog({
            kind: 'ready',
            total: response.total,
            games: response.games,
            nextOffset: response.offset + response.games.length,
          })
        }
      })
      .catch((error: unknown) => {
        if (ignore || (error instanceof DOMException && error.name === 'AbortError')) return
        setStoredFor(catalogRequest)
        if (error instanceof CatalogRequestError && error.failure === 'not_connected') {
          onSessionFailure(error.failure)
          setCatalog({ kind: 'not-connected' })
        } else if (error instanceof CatalogRequestError && error.failure === 'session_unavailable') {
          onSessionFailure(error.failure)
          setCatalog({ kind: 'session-unavailable' })
        } else {
          setCatalog({ kind: 'error' })
        }
      })

    return () => {
      ignore = true
      controller.abort()
    }
  }, [catalogRequest, filters, onSessionFailure])

  useEffect(() => () => {
    olderRequest.current?.abort()
    refreshRequest.current?.abort()
  }, [])

  // Layout effect: move focus in the same commit that shows the new content.
  useLayoutEffect(() => {
    if (focusTarget.current === 'library' && catalog.kind === 'ready') {
      libraryRef.current?.focus()
      focusTarget.current = null
    } else if (focusTarget.current === 'count' && !loadingOlder) {
      countRef.current?.focus()
      focusTarget.current = null
    }
  }, [catalog, loadingOlder])

  /** Loads the next page; the button moves focus to the count, scrolling does not. */
  const loadOlder = async (moveFocus: boolean) => {
    if (catalog.kind !== 'ready' || loadingOlder || catalog.nextOffset >= catalog.total) return

    const expectedOffset = catalog.nextOffset
    const controller = new AbortController()
    olderRequest.current?.abort()
    olderRequest.current = controller
    setLoadingOlder(true)
    setOlderError(false)

    try {
      const page = await requestCatalog(expectedOffset, controller.signal, filters)
      if (page.offset !== expectedOffset) throw new Error('Unexpected catalog page')
      // An empty page before the end would never move the list on; treat it as a failure so
      // scrolling does not ask for the same page again and again.
      if (page.games.length === 0 && page.offset < page.total) throw new Error('Empty catalog page')
      if (moveFocus) focusTarget.current = 'count'
      setCatalog((current) => {
        if (current.kind !== 'ready') return current
        const knownIds = new Set(current.games.map((game) => gameKey(game)))
        const additions = page.games.filter((game) => !knownIds.has(gameKey(game)))
        return {
          kind: 'ready',
          total: page.total,
          games: [...current.games, ...additions],
          nextOffset: page.offset + page.games.length,
        }
      })
    } catch (error: unknown) {
      if (error instanceof CatalogRequestError && error.failure === 'not_connected') {
        onSessionFailure(error.failure)
        setCatalog({ kind: 'not-connected' })
      } else if (error instanceof CatalogRequestError && error.failure === 'session_unavailable') {
        onSessionFailure(error.failure)
        setCatalog({ kind: 'session-unavailable' })
      } else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setOlderError(true)
      }
    } finally {
      if (olderRequest.current === controller) olderRequest.current = null
      setLoadingOlder(false)
    }
  }

  // Scrolling near the end of the list loads the next page by itself. It waits after a failure,
  // so a broken connection is not retried in a loop; the button then tries again.
  const olderSentinel = useRef<HTMLDivElement | null>(null)
  const loadOlderOnScroll = useRef(loadOlder)
  useLayoutEffect(() => {
    loadOlderOnScroll.current = loadOlder
  })
  const moreToLoad = catalog.kind === 'ready' && catalog.nextOffset < catalog.total
  useEffect(() => {
    const sentinel = olderSentinel.current
    if (!moreToLoad || olderError || sentinel === null || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadOlderOnScroll.current(false)
    }, { rootMargin: '0px 0px 600px 0px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [moreToLoad, olderError, loadingOlder])

  if (connectionState === 'checking') {
    return <ConnectionMessage libraryRef={libraryRef} title="Checking Lichess connection…" />
  }

  if (connectionState === 'disconnected' || catalog.kind === 'not-connected') {
    return (
      <ConnectionMessage
        libraryRef={libraryRef}
        title="Connect Lichess to view stored games"
        description="Open Dashboard to connect or reconnect your account. Your existing local games are unchanged."
      />
    )
  }

  if (connectionState === 'unavailable' || catalog.kind === 'session-unavailable') {
    return (
      <ConnectionMessage
        libraryRef={libraryRef}
        title="Lichess connection is unavailable"
        description="Your stored games remain local and unchanged. Open Dashboard to retry the connection."
      />
    )
  }

  if (accountId === null || catalog.kind === 'idle') {
    return <ConnectionMessage libraryRef={libraryRef} title="Checking stored games…" />
  }

  if (catalog.kind === 'loading') {
    return (
      <section ref={libraryRef} className={styles.library} aria-live="polite" tabIndex={-1}>
        {filterControls()}
        <div className={styles.loadingGrid} aria-label="Loading stored games">
          {[0, 1, 2].map((card) => (
            <article className={styles.loadingCard} key={card} aria-hidden="true">
              <span className={styles.loadingHeading} />
              <span className={styles.loadingTitle} />
              <span className={styles.loadingLine} />
              <span className={styles.loadingOpening} />
              <span className={styles.loadingDetails} />
              <span className={styles.loadingStatus} />
            </article>
          ))}
        </div>
      </section>
    )
  }

  if (catalog.kind === 'error') {
    return (
      <section ref={libraryRef} className={styles.library} aria-live="polite" tabIndex={-1}>
        {filterControls()}
        <div className={styles.message} role="alert">
          <h3>Stored games could not be loaded</h3>
          <p>Your local data was not changed.</p>
          <button
            type="button"
            onClick={() => {
              focusTarget.current = 'library'
              setRefreshKey((key) => key + 1)
            }}
          >
            Try again
          </button>
        </div>
      </section>
    )
  }

  if (catalog.games.length === 0) {
    if (narrowed) {
      return (
        <section ref={libraryRef} className={styles.library} tabIndex={-1}>
          {filterControls()}
          <div className={styles.message}>
            <h3>No games match these filters</h3>
            <p>Clear filters to see all your {list.noun} again.</p>
            <button type="button" onClick={() => changeFilters(baseline)}>
              Clear filters
            </button>
          </div>
        </section>
      )
    }
    return <EmptyCatalog libraryRef={libraryRef} noun={list.noun} empty={list.empty} />
  }

  return (
    <section ref={libraryRef} className={styles.library} tabIndex={-1}>
      {filterControls()}
      <GameAnalysisPanel
        job={analysis.job}
        opponentName={analyzedOpponentName(analysis.job)}
        starting={analysis.starting}
        canceling={analysis.canceling}
        startFailure={analysis.startFailure}
        onCancel={analysis.cancel}
        onRetry={retryAnalysis}
        onDismiss={analysis.dismiss}
      />
      <p ref={countRef} className={styles.count} tabIndex={-1}>
        {catalogCount(catalog.games.length, catalog.total, narrowed, list.noun)}
      </p>
      {selectedCount > 0 && (
        <aside className={styles.selectionBar} aria-live="polite">
          <strong>
            {selectedCount} {selectedCount === 1 ? 'game' : 'games'} selected
          </strong>
          <span>
            {selection.kind === 'filtered'
              ? 'All analysis-eligible games matching the current filters.'
              : 'Selected games are ready for a later eligible action.'}
          </span>
        </aside>
      )}
      {favoritesFailed && <p role="status">Favorites could not be loaded, so the stars are hidden. Reopen Games to try again.</p>}
      {favoriteMessage !== null && <p role="alert">{favoriteMessage}</p>}
      <div className={styles.gameGrid}>
        {catalog.games.map((game) => (
          <GameCard
            key={gameKey(game)}
            game={game}
            selected={game.analysis.eligible && gameIsSelected(gameKey(game))}
            onSelectionChange={() => toggleGameSelection(game)}
            currentJob={analysis.job !== null && gameKey(jobGame(analysis.job)) === gameKey(game) ? analysis.job : null}
            analysisLocked={analysisLocked}
            onAnalyze={(perspective) => startGameAnalysis(game, perspective)}
            favorite={favorites === null ? null : favorites.has(gameKey(game))}
            starring={starring !== null}
            onFavorite={() => void toggleFavorite(game)}
          />
        ))}
      </div>
      {catalog.nextOffset < catalog.total && (
        <div ref={olderSentinel} className={styles.loadOlder}>
          <button type="button" disabled={loadingOlder} onClick={() => void loadOlder(true)}>
            {loadingOlder ? 'Loading older games…' : 'Load older games'}
          </button>
          {olderError && <p role="alert">Older games could not be loaded. Try again.</p>}
        </div>
      )}
    </section>
  )
}

/** Whether filters narrow the games beyond the list's own condition. */
function hasNarrowingFilters(filters: CatalogFilters, baseline: CatalogFilters) {
  return activeFilterCount(filters) > activeFilterCount(baseline)
}

function catalogCount(loaded: number, total: number, narrowed: boolean, noun: string) {
  if (narrowed) {
    if (loaded !== total) return `${loaded} of ${total} matching games loaded`
    return `${total} matching ${total === 1 ? 'game' : 'games'}`
  }
  return loaded === total ? gameCountText(total, noun) : `${loaded} of ${total} ${noun} loaded`
}
