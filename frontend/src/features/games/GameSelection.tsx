// Choosing games in a Games list: one by one, or every analysis-eligible game the filters match.
// Moved from GamesLibrary.tsx.
import { useEffect, useRef, useState } from 'react'
import styles from './GamesLibrary.module.css'
import { CatalogRequestError, requestEligibleSelectionTotal, type CatalogFilters, type CatalogGame } from './gameCatalog'
import { gameKey } from './gameRef'

export type GameSelection =
  | { kind: 'explicit'; ids: Set<string> }
  | { kind: 'filtered'; total: number; excludedIds: Set<string> }

export const emptySelection = (): GameSelection => ({ kind: 'explicit', ids: new Set() })

/** The selected games, and the actions on them; Select All Filtered asks the server how many match. */
export function useGameSelection(
  filters: CatalogFilters,
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void,
) {
  const [selection, setSelection] = useState<GameSelection>(emptySelection)
  const [selectionLoading, setSelectionLoading] = useState(false)
  const [selectionError, setSelectionError] = useState(false)
  const [selectionEmpty, setSelectionEmpty] = useState(false)
  const selectionRequest = useRef<AbortController | null>(null)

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

  useEffect(() => () => selectionRequest.current?.abort(), [])

  return {
    selection, selectedCount, gameIsSelected, toggleGameSelection, clearSelection, selectAllFiltered,
    selectionLoading, selectionError, selectionEmpty,
  }
}

/** Select All Filtered and Clear Selection, with what a selection request reported. */
export function SelectionTools({
  selectedCount,
  loading,
  error,
  empty,
  onSelectAll,
  onClear,
}: {
  selectedCount: number
  loading: boolean
  error: boolean
  empty: boolean
  onSelectAll: () => void
  onClear: () => void
}) {
  return (
      <section className={styles.selectionActions} aria-label="Game selection">
        <div>
          <button
            type="button"
            disabled={loading}
            onClick={onSelectAll}
          >
            {loading ? 'Selecting filtered games…' : 'Select All Filtered'}
          </button>
          <button type="button" disabled={selectedCount === 0} onClick={onClear}>
            Clear Selection
          </button>
        </div>
        <p>Only analysis-eligible games can be selected. Changing filters clears selection.</p>
        {error && (
          <p role="alert">Filtered games could not be selected. Try again.</p>
        )}
        {empty && (
          <p role="status">No analysis-eligible games match the current filters.</p>
        )}
      </section>
  )
}
