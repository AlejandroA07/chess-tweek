import { useQuery, useQueryClient } from '@tanstack/react-query'
import { checkPuzzleLevel, CORPUS_QUERY } from '../features/puzzles/puzzleCorpus'
import { storeResult } from '../shared/api/queryClient'

const CHECK_MS = 15 * 60_000

/**
 * Has the server read the connected player's Lichess puzzle rating when the app opens and every
 * 15 minutes, so the puzzle library follows it (docs/specs/puzzle-library-filter.md, Automatic
 * level). A failed check changes nothing on screen; the next one tries again.
 */
export function usePuzzleLevel(lichessAccount: string | null) {
  const queryClient = useQueryClient()
  useQuery({
    queryKey: ['puzzle-level', lichessAccount],
    queryFn: async () => {
      const status = await checkPuzzleLevel()
      await storeResult(queryClient, CORPUS_QUERY, status)
      return status.level
    },
    enabled: lichessAccount !== null,
    staleTime: CHECK_MS,
    refetchInterval: CHECK_MS,
  })
}
