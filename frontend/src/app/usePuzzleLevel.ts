import { useQuery, useQueryClient } from '@tanstack/react-query'
import { checkPuzzleLevel, CORPUS_QUERY, isStarter, type CorpusStatus } from '../features/puzzles/puzzleCorpus'
import { storeResult } from '../shared/api/queryClient'

const CHECK_MS = 15 * 60_000
/** While the library is still on its way to the rating. */
const SOON_MS = 15_000

/**
 * Has the server read the connected player's Lichess puzzle rating, if any, and bring the puzzle
 * library to the app's rating when the app opens and every 15 minutes, which also stores the starter
 * pack and starts the first download (docs/specs/player-rating.md). A failed check changes nothing
 * on screen; the next one tries again.
 */
export function usePuzzleLevel(open: boolean, lichessAccount: string | null) {
  const queryClient = useQueryClient()
  useQuery({
    queryKey: ['puzzle-level', lichessAccount],
    queryFn: async () => {
      const status = await checkPuzzleLevel()
      await storeResult(queryClient, CORPUS_QUERY, status)
      return pending(status)
    },
    enabled: open,
    staleTime: CHECK_MS,
    refetchInterval: (query) => query.state.data === true ? SOON_MS : CHECK_MS,
  })
}

function pending({ level, stored }: CorpusStatus) {
  return level.features.some((feature) => feature.waiting)
    || (level.automatic && (level.waiting || stored === null || isStarter(stored)))
}
