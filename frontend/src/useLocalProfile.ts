import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from './queryClient'
import { createProfile, PROFILE_QUERY, readProfile } from './profileApi'

/** The name a profile gets when no Lichess account is connected; it can be changed in Settings. */
export const DEFAULT_PROFILE_NAME = 'Player'

/**
 * This copy's local profile (docs/specs/platform-upgrade.md, Part 2.1, owner decision 12). The
 * first time the app finds none, it creates one without asking, named `name` once that is known:
 * the connected Lichess username, or `DEFAULT_PROFILE_NAME`. Pass null while the session is still
 * being read. Nothing here ever blocks the app: a failed read or creation is tried again on the
 * next start.
 */
export function useLocalProfile(name: string | null) {
  const queryClient = useQueryClient()
  const profileQuery = useQuery({ queryKey: PROFILE_QUERY, queryFn: ({ signal }) => readProfile(signal) })
  const creating = useRef(false)
  const missing = profileQuery.data === null

  useEffect(() => {
    if (!missing || name === null || creating.current) return
    creating.current = true
    createProfile(name).then(
      (profile) => storeResult(queryClient, PROFILE_QUERY, profile),
      // Another tab may have created it first; read whatever is there now.
      () => queryClient.invalidateQueries({ queryKey: PROFILE_QUERY }),
    ).catch(() => undefined)
  }, [missing, name, queryClient])

  return profileQuery.data ?? null
}
