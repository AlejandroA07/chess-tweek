// What the Repertoires page and training both read.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { fetchLine } from './openingExplorer'
import { loadRepertoires } from './repertoireApi'
import { otherFailure, type OnSessionFailure } from './repertoireText'
import { useSavedOpenings } from './savedOpenings'

/** The owner's openings with how to change them, and all their repertoires. */
export function useRepertoireLibrary(onSessionFailure: OnSessionFailure) {
  const saved = useSavedOpenings(onSessionFailure)
  const query = useQuery({ queryKey: queryKeys.openingRepertoires, queryFn: ({ signal }) => loadRepertoires(signal) })
  useReadFailure(query, otherFailure, onSessionFailure, ignoreFailure)
  return { saved, query }
}

export type RepertoireLibraryData = ReturnType<typeof useRepertoireLibrary>

/** The game from its first move: each move's position, and the name of the opening it reaches. */
export function useGameLine(moves: readonly string[], onSessionFailure: OnSessionFailure) {
  const query = useQuery({
    queryKey: ['repertoire', 'game-line', moves.join(',')],
    queryFn: ({ signal }) => fetchLine(null, moves, signal),
    placeholderData: keepPreviousData,
  })
  const failure = useReadFailure(query, otherFailure, onSessionFailure, ignoreFailure)
  return {
    line: query.data ?? null,
    settled: query.data !== undefined && !query.isPlaceholderData,
    failed: query.isError && failure !== null,
  }
}
