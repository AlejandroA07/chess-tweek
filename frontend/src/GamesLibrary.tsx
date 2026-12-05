import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import styles from './GamesLibrary.module.css'
import { GameAnalysisPanel } from './GameAnalysisPanel'
import { GameCatalogFilters } from './GameCatalogFilters'
import { GameRetrievalPanel } from './GameRetrievalPanel'
import type { RetrievalSite } from './gameRetrieval'
import {
  CatalogRequestError,
  EMPTY_CATALOG_FILTERS,
  activeFilterCount,
  CATALOG_PAGE_SIZE,
  requestCatalog,
  requestEligibleSelectionTotal,
  openingLabel,
  sourceLabel,
  type CatalogFilters,
  type AnalysisVersionSummary,
  type CatalogGame,
} from './gameCatalog'
import { jobGame, type AnalysisJob, type AnalysisPerspective } from './analysis'
import { FavoriteStar } from './FavoriteStar'
import { FavoriteRequestError, favoriteFailureText, loadFavoriteKeys, setFavorite } from './favoriteGames'
import { gameKey } from './gameRef'
import { useGameAnalysis } from './useGameAnalysis'

type CatalogState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; total: number; games: CatalogGame[]; nextOffset: number }
  | { kind: 'not-connected' }
  | { kind: 'session-unavailable' }
  | { kind: 'error' }

type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'

type GameSelection =
  | { kind: 'explicit'; ids: Set<string> }
  | { kind: 'filtered'; total: number; excludedIds: Set<string> }

const emptySelection = (): GameSelection => ({ kind: 'explicit', ids: new Set() })

export function GamesLibrary({
  accountId,
  accountUsername,
  connectionState,
  onSessionFailure,
}: {
  accountId: string | null
  accountUsername: string | null
  connectionState: ConnectionState
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const [catalog, setCatalog] = useState<CatalogState>({ kind: 'idle' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderError, setOlderError] = useState(false)
  const [retrievalSite, setRetrievalSite] = useState<RetrievalSite | null>(null)
  const [filters, setFilters] = useState<CatalogFilters>(EMPTY_CATALOG_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [selection, setSelection] = useState<GameSelection>(emptySelection)
  const [selectionLoading, setSelectionLoading] = useState(false)
  const [selectionError, setSelectionError] = useState(false)
  const [selectionEmpty, setSelectionEmpty] = useState(false)
  const olderRequest = useRef<AbortController | null>(null)
  const selectionRequest = useRef<AbortController | null>(null)
  const libraryRef = useRef<HTMLElement | null>(null)
  const countRef = useRef<HTMLParagraphElement | null>(null)
  const focusTarget = useRef<'library' | 'count' | null>(null)
  const lichessTriggerRef = useRef<HTMLButtonElement | null>(null)
  const chessComTriggerRef = useRef<HTMLButtonElement | null>(null)
  const retrievalTriggers: RetrievalTriggers = { lichess: lichessTriggerRef, chesscom: chessComTriggerRef }
  const lastAnalysisRequest = useRef<{
    gameKey: string
    perspective: AnalysisPerspective
    opponentName: string
  } | null>(null)

  // The favorite games' keys; null while unknown, and then no star is shown.
  const [favorites, setFavorites] = useState<Set<string> | null>(null)
  const [favoritesFailed, setFavoritesFailed] = useState(false)
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null)
  // The game whose star is being saved; every star waits until then.
  const [starring, setStarring] = useState<string | null>(null)
  useEffect(() => {
    if (connectionState !== 'connected') return
    const controller = new AbortController()
    loadFavoriteKeys(controller.signal)
      .then((keys) => {
        setFavorites(keys)
        setFavoritesFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFavoritesFailed(true)
      })
    return () => controller.abort()
  }, [connectionState])

  /** Stars or unstars a game at once, and puts the star back if the change fails. */
  const toggleFavorite = async (game: CatalogGame) => {
    if (favorites === null || starring !== null) return
    const key = gameKey(game)
    setStarring(key)
    setFavoriteMessage(null)
    const favorite = !favorites.has(key)
    const flip = (on: boolean) => setFavorites((current) => {
      if (current === null) return current
      const next = new Set(current)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
    flip(favorite)
    try {
      await setFavorite(game, favorite)
    } catch (error) {
      flip(!favorite)
      if (error instanceof FavoriteRequestError && error.code === 'not_connected') {
        onSessionFailure('not_connected')
        return
      }
      setFavoriteMessage(favoriteFailureText(error))
    } finally {
      setStarring(null)
    }
  }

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
    lastAnalysisRequest.current = {
      gameKey: gameKey(game),
      perspective,
      opponentName: game.opponent.name,
    }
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
    const last = lastAnalysisRequest.current
    return last !== null && last.gameKey === gameKey(jobGame(job)) ? last.opponentName : null
  }

  const closeRetrieval = () => {
    const site = retrievalSite
    setRetrievalSite(null)
    if (site !== null) retrievalTriggers[site].current?.focus()
  }

  const retrievalPanel = retrievalSite !== null && accountUsername !== null
    ? (
        <GameRetrievalPanel
          key={retrievalSite}
          site={retrievalSite}
          lichessUsername={accountUsername}
          onClose={closeRetrieval}
          onComplete={() => {
            selectionRequest.current?.abort()
            setSelection(emptySelection())
            setSelectionLoading(false)
            setSelectionError(false)
            setSelectionEmpty(false)
            setRefreshKey((key) => key + 1)
          }}
          onSessionFailure={onSessionFailure}
        />
      )
    : null

  const connectedView = (content: ReactNode) => <>{content}{retrievalPanel}</>

  const selectedCount = selection.kind === 'explicit'
    ? selection.ids.size
    : selection.total - selection.excludedIds.size

  const gameIsSelected = (key: string) => selection.kind === 'explicit'
    ? selection.ids.has(key)
    : !selection.excludedIds.has(key)

  const toggleGameSelection = (game: CatalogGame) => {
    if (!game.analysis.eligible) return
    setSelection((current) => {
      if (current.kind === 'filtered') {
        const excludedIds = new Set(current.excludedIds)
        if (excludedIds.has(gameKey(game))) excludedIds.delete(gameKey(game))
        else excludedIds.add(gameKey(game))
        return { ...current, excludedIds }
      }
      const ids = new Set(current.ids)
      if (ids.has(gameKey(game))) ids.delete(gameKey(game))
      else ids.add(gameKey(game))
      return { kind: 'explicit', ids }
    })
  }

  const clearSelection = () => {
    selectionRequest.current?.abort()
    setSelection(emptySelection())
    setSelectionLoading(false)
    setSelectionError(false)
    setSelectionEmpty(false)
  }

  const changeFilters = (next: CatalogFilters) => {
    clearSelection()
    setFilters(next)
  }

  // The selection tools appear once a game is selected or a filter narrows the games, and stay
  // while a selection request runs or reports its outcome.
  const selectionToolsShown = selectedCount > 0 || hasNarrowingFilters(filters)
    || selectionLoading || selectionError || selectionEmpty

  // Every view of the library renders the same filters and selection tools, so neither flickers
  // away while the catalog reloads.
  const filterControls = () => (
    <GameCatalogFilters
      filters={filters}
      open={filtersOpen}
      onOpenChange={setFiltersOpen}
      onChange={changeFilters}
      onClear={() => changeFilters(EMPTY_CATALOG_FILTERS)}
    >
      {selectionToolsShown ? (
        <section className={styles.selectionActions} aria-label="Game selection">
          <div>
            <button
              type="button"
              disabled={selectionLoading}
              onClick={() => void selectAllFiltered()}
            >
              {selectionLoading ? 'Selecting filtered games…' : 'Select All Filtered'}
            </button>
            <button type="button" disabled={selectedCount === 0} onClick={clearSelection}>
              Clear Selection
            </button>
          </div>
          <p>Only analysis-eligible games can be selected. Changing filters clears selection.</p>
          {selectionError && (
            <p role="alert">Filtered games could not be selected. Try again.</p>
          )}
          {selectionEmpty && (
            <p role="status">No analysis-eligible games match the current filters.</p>
          )}
        </section>
      ) : null}
    </GameCatalogFilters>
  )

  const selectAllFiltered = async () => {
    const controller = new AbortController()
    selectionRequest.current?.abort()
    selectionRequest.current = controller
    setSelectionLoading(true)
    setSelectionError(false)
    setSelectionEmpty(false)
    try {
      const total = await requestEligibleSelectionTotal(controller.signal, filters)
      setSelection(total === 0
        ? emptySelection()
        : { kind: 'filtered', total, excludedIds: new Set() })
      setSelectionEmpty(total === 0)
    } catch (error: unknown) {
      if (error instanceof CatalogRequestError && error.failure === 'not_connected') {
        onSessionFailure(error.failure)
      } else if (error instanceof CatalogRequestError && error.failure === 'session_unavailable') {
        onSessionFailure(error.failure)
      } else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setSelectionError(true)
      }
    } finally {
      if (selectionRequest.current === controller) {
        selectionRequest.current = null
        setSelectionLoading(false)
      }
    }
  }

  useEffect(() => {
    if (accountId === null) {
      setCatalog({ kind: 'idle' })
      return
    }

    const controller = new AbortController()
    let ignore = false
    olderRequest.current?.abort()
    refreshRequest.current?.abort()
    setCatalog({ kind: 'loading' })
    setLoadingOlder(false)
    setOlderError(false)

    void requestCatalog(0, controller.signal, filters)
      .then((response) => {
        if (!ignore) {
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
  }, [accountId, filters, onSessionFailure, refreshKey])

  useEffect(() => () => {
    olderRequest.current?.abort()
    selectionRequest.current?.abort()
    refreshRequest.current?.abort()
  }, [])

  useEffect(() => {
    selectionRequest.current?.abort()
    setSelection(emptySelection())
    setSelectionLoading(false)
    setSelectionError(false)
    setSelectionEmpty(false)
  }, [accountId])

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
    return connectedView(
      <section ref={libraryRef} className={styles.library} aria-live="polite" tabIndex={-1}>
        <LibraryHeading onGetGames={setRetrievalSite} triggers={retrievalTriggers} />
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
    return connectedView(
      <section ref={libraryRef} className={styles.library} aria-live="polite" tabIndex={-1}>
        <LibraryHeading onGetGames={setRetrievalSite} triggers={retrievalTriggers} />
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
            Retry
          </button>
        </div>
      </section>
    )
  }

  if (catalog.games.length === 0) {
    if (hasNarrowingFilters(filters)) {
      return connectedView(
        <section ref={libraryRef} className={styles.library} tabIndex={-1}>
          <LibraryHeading onGetGames={setRetrievalSite} triggers={retrievalTriggers} />
          {filterControls()}
          <div className={styles.message}>
            <h3>No games match these filters</h3>
            <p>Clear filters to return to your complete stored library.</p>
            <button type="button" onClick={() => changeFilters(EMPTY_CATALOG_FILTERS)}>
              Clear filters
            </button>
          </div>
        </section>,
      )
    }
    return connectedView(
      <EmptyCatalog
        libraryRef={libraryRef}
        onGetGames={setRetrievalSite}
        triggers={retrievalTriggers}
      />,
    )
  }

  return connectedView(
    <section ref={libraryRef} className={styles.library} tabIndex={-1}>
      <LibraryHeading onGetGames={setRetrievalSite} triggers={retrievalTriggers} />
      {filterControls()}
      <GameAnalysisPanel
        job={analysis.job}
        opponentName={analyzedOpponentName(analysis.job)}
        starting={analysis.starting}
        canceling={analysis.canceling}
        startFailure={analysis.startFailure}
        now={Date.now()}
        onCancel={analysis.cancel}
        onRetry={retryAnalysis}
        onDismiss={analysis.dismiss}
      />
      <p ref={countRef} className={styles.count} tabIndex={-1}>
        {catalogCount(catalog.games.length, catalog.total, filters)}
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

type RetrievalTriggers = Record<RetrievalSite, RefObject<HTMLButtonElement | null>>

function LibraryHeading({
  onGetGames,
  triggers,
}: {
  onGetGames?: (site: RetrievalSite) => void
  triggers?: RetrievalTriggers
}) {
  return (
    <header className={styles.heading}>
      <div>
        <p className={styles.eyebrow}>Local game library</p>
        <h2>Stored games</h2>
        <p>Completed Lichess and Chess.com games are stored locally on this Mac.</p>
      </div>
      {onGetGames && (
        <div className={styles.headingActions}>
          <button ref={triggers?.lichess} type="button" onClick={() => onGetGames('lichess')}>
            Get Lichess Games
          </button>
          <button ref={triggers?.chesscom} type="button" onClick={() => onGetGames('chesscom')}>
            Get Chess.com Games
          </button>
        </div>
      )}
    </header>
  )
}

function EmptyCatalog({
  libraryRef,
  onGetGames,
  triggers,
}: {
  libraryRef: RefObject<HTMLElement | null>
  onGetGames: (site: RetrievalSite) => void
  triggers: RetrievalTriggers
}) {
  return (
    <section ref={libraryRef} className={styles.library} tabIndex={-1}>
      <LibraryHeading onGetGames={onGetGames} triggers={triggers} />
      <div className={styles.message}>
        <h3>No games stored on this Mac</h3>
        <p>Choose Get Lichess Games or Get Chess.com Games to build your local library.</p>
      </div>
    </section>
  )
}

function ConnectionMessage({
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
      <LibraryHeading />
      <div className={styles.message}>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
        {(title.startsWith('Connect') || title.startsWith('Lichess')) && (
          <a href="#/dashboard">Open Dashboard</a>
        )}
      </div>
    </section>
  )
}

function GameCard({
  game,
  selected,
  onSelectionChange,
  currentJob,
  analysisLocked,
  onAnalyze,
  favorite,
  starring,
  onFavorite,
}: {
  game: CatalogGame
  selected: boolean
  onSelectionChange: () => void
  currentJob: AnalysisJob | null
  analysisLocked: boolean
  onAnalyze: (perspective: AnalysisPerspective) => void
  /** Whether the game is a favorite; null while the favorites are unknown. */
  favorite: boolean | null
  /** Whether a star change is being saved; every star waits until then. */
  starring: boolean
  onFavorite: () => void
}) {
  const result = titleCase(game.result)
  const opponentName = game.opponent.title
    ? `${game.opponent.title} ${game.opponent.name}`
    : game.opponent.name
  const opening = game.opening
    ? openingLabel(game.opening)
    : 'Opening unavailable'

  return (
    <article
      className={styles.gameCard}
      aria-label={`${result} against ${game.opponent.name}`}
      data-selected={selected}
    >
      <label className={styles.selectionToggle} data-eligible={game.analysis.eligible}>
        <input
          type="checkbox"
          checked={selected}
          disabled={!game.analysis.eligible}
          aria-label={game.analysis.eligible
            ? `Select game against ${game.opponent.name}`
            : `${game.opponent.name} cannot be selected because analysis is unavailable`}
          onChange={onSelectionChange}
        />
        <span>{game.analysis.eligible ? 'Select game' : 'Selection unavailable'}</span>
      </label>
      <div className={styles.cardHeading}>
        <span className={styles.result} data-result={game.result}>{result}</span>
        <span className={styles.cardMeta}>
          <span className={styles.source} data-source={game.source}>{sourceLabel(game.source)}</span>
          <span>{formatDate(game.playedAt)}</span>
          {favorite !== null && <FavoriteStar favorite={favorite} opponent={game.opponent.name} busy={starring} onToggle={onFavorite} />}
        </span>
      </div>
      <h3>{opening}</h3>
      <p className={styles.opponent}>vs {opponentName}</p>
      <p className={styles.rating}>
        {formatOpponent(game)} · You {formatRating(game.ownerRating)}
        {formatRatingChange(game.ownerRatingChange)}
      </p>
      <dl className={styles.details}>
        <div>
          <dt>Moves</dt>
          <dd>{game.moves}</dd>
        </div>
        <div>
          <dt>Color</dt>
          <dd>{titleCase(game.ownerColor)}</dd>
        </div>
        <div>
          <dt>Clock</dt>
          <dd>{game.timeControl.label} {titleCase(game.speed)}</dd>
        </div>
        <div>
          <dt>Game</dt>
          <dd>{game.rated ? 'Rated' : 'Casual'}</dd>
        </div>
        <div>
          <dt>Opponent</dt>
          <dd>{opponentType(game)}</dd>
        </div>
      </dl>
      <a
        className={styles.openGame}
        href={`#/games/${gameKey(game)}`}
        aria-label={`Open game against ${game.opponent.name}`}
      >
        Open Game
      </a>
      {game.analysis.eligible ? (
        <>
          <div className={styles.analysisGroup} aria-label="Analysis status">
            <AnalysisBadge
              side="My moves"
              version={game.analysis.myMoves}
              job={currentJob !== null && currentJob.perspective !== 'opponent_moves' ? currentJob : null}
            />
            <AnalysisBadge
              side="Opponent moves"
              version={game.analysis.opponentMoves}
              job={currentJob !== null && currentJob.perspective !== 'my_moves' ? currentJob : null}
            />
          </div>
          <AnalysisActions
            game={game}
            locked={analysisLocked}
            onAnalyze={onAnalyze}
          />
        </>
      ) : (
        <p className={styles.analysis} data-eligible="false">
          Catalog only — analysis unavailable
        </p>
      )}
    </article>
  )
}

function AnalysisBadge({
  side,
  version,
  job,
}: {
  side: string
  version: AnalysisVersionSummary | null
  job: AnalysisJob | null
}) {
  if (job?.state === 'running') {
    return <p className={styles.analysis} data-analysis="running">{side} · Analyzing…</p>
  }
  const failed = job?.state === 'failed'
    ? <span className={styles.analysisFailure}>Last analysis failed. Nothing was saved.</span>
    : null
  if (version === null) {
    return (
      <p className={styles.analysis} data-analysis={failed ? 'failed' : undefined}>
        {side} · Not analyzed
        {failed}
      </p>
    )
  }
  return (
    <p className={styles.analysis} data-analysis={failed ? 'failed' : 'analyzed'}>
      {side} · Analyzed
      <span className={styles.analysisCounts}>{severityCounts(version)}</span>
      {!version.currentProfile && (
        <span className={styles.analysisProfile}>Earlier engine profile</span>
      )}
      {failed}
    </p>
  )
}

/**
 * Offers only the sides without a stored analysis: a completed side is never analyzed again. The
 * More control appears only while both sides are missing, for Opponent Moves and Both Sides.
 */
function AnalysisActions({
  game,
  locked,
  onAnalyze,
}: {
  game: CatalogGame
  locked: boolean
  onAnalyze: (perspective: AnalysisPerspective) => void
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const moreButton = useRef<HTMLButtonElement | null>(null)
  const optionsId = `analysis-options-${game.source}-${game.id}`
  const myMovesMissing = game.analysis.myMoves === null
  const opponentMovesMissing = game.analysis.opponentMoves === null

  if (!myMovesMissing && !opponentMovesMissing) {
    return null
  }

  const choose = (perspective: AnalysisPerspective) => {
    setMoreOpen(false)
    onAnalyze(perspective)
  }
  const primary: AnalysisPerspective = myMovesMissing ? 'my_moves' : 'opponent_moves'
  const hasMore = myMovesMissing && opponentMovesMissing

  return (
    <div className={styles.analysisActions}>
      <div className={styles.analysisButtons}>
        <button
          type="button"
          className={styles.analyzeButton}
          disabled={locked}
          onClick={() => choose(primary)}
          aria-label={`Analyze ${primary === 'my_moves' ? 'my' : 'opponent'} moves against ${game.opponent.name}`}
        >
          {primary === 'my_moves' ? 'Analyze My Moves' : 'Analyze Opponent Moves'}
        </button>
        {hasMore && (
          <button
            ref={moreButton}
            type="button"
            className={styles.moreButton}
            disabled={locked}
            aria-expanded={moreOpen}
            aria-controls={moreOpen ? optionsId : undefined}
            aria-label={`More analysis options for the game against ${game.opponent.name}`}
            onClick={() => setMoreOpen((open) => !open)}
          >
            More
          </button>
        )}
      </div>
      {hasMore && moreOpen && !locked && (
        <div
          id={optionsId}
          className={styles.moreOptions}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setMoreOpen(false)
              moreButton.current?.focus()
            }
          }}
        >
          <button type="button" onClick={() => choose('opponent_moves')}>
            Analyze Opponent Moves
          </button>
          <button type="button" onClick={() => choose('both')}>
            Analyze Both Sides
          </button>
        </div>
      )}
      {locked && <p className={styles.analysisNote}>Available when the current analysis finishes.</p>}
    </div>
  )
}

function severityCounts(version: AnalysisVersionSummary) {
  const parts = [
    plural(version.blunders, 'Blunder'),
    plural(version.mistakes, 'Mistake'),
    plural(version.inaccuracies, 'Inaccuracy', 'Inaccuracies'),
  ]
  return parts.join(' · ')
}

function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

function formatOpponent(game: CatalogGame) {
  if (game.opponent.type === 'lichess_ai' && game.opponent.aiLevel !== null) {
    return `Lichess AI level ${game.opponent.aiLevel}`
  }
  return formatRating(game.opponent.rating)
}

function formatRating(value: number | null) {
  return value === null ? 'Unrated' : value.toLocaleString('en-US')
}

function formatRatingChange(value: number | null) {
  if (value === null) return ''
  if (value === 0) return ' (\u00b10)'
  return value > 0 ? ` (+${value})` : ` (\u2212${Math.abs(value)})`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value))
}

function opponentType(game: CatalogGame) {
  return {
    human: 'Human',
    bot: 'Bot',
    lichess_ai: 'Lichess AI',
    anonymous: 'Anonymous',
  }[game.opponent.type]
}

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function hasNarrowingFilters(filters: CatalogFilters) {
  return activeFilterCount(filters) > 0
}

function catalogCount(loaded: number, total: number, filters: CatalogFilters) {
  if (hasNarrowingFilters(filters)) {
    if (loaded !== total) return `${loaded} of ${total} matching games loaded`
    return `${total} matching ${total === 1 ? 'game' : 'games'}`
  }
  return loaded === total
    ? `${total} stored ${total === 1 ? 'game' : 'games'}`
    : `${loaded} of ${total} stored games loaded`
}
