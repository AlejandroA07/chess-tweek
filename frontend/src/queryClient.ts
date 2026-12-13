import { QueryClient } from '@tanstack/react-query'

/**
 * The client that holds every server read. The settings keep the behaviour pages had before
 * TanStack Query: no automatic retries (a lost session or a refused request is shown at once,
 * with its own Try again), and no refetching when the window regains focus or the network returns.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
    },
  })
}
