import { QueryClient, type QueryKey, type Updater } from '@tanstack/react-query'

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

/**
 * Stores an action's result as the read's data, after cancelling any read of the same key that
 * is still under way: that read started before the action and would answer with older data.
 * The cancel finishes first, because a cancelled read restores the state it started from.
 */
export async function storeResult<T>(
  client: QueryClient,
  queryKey: QueryKey,
  update: Updater<T | undefined, T | undefined>,
) {
  await client.cancelQueries({ queryKey })
  client.setQueryData<T>(queryKey, update)
}
