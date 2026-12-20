import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import { CHESSCOM_USERNAME_QUERY, requestChessComUsername } from '../games/chessComPlayer'
import { createProfile, PROFILE_QUERY, readProfile } from './profileApi'

/** The name a profile gets when neither a Chess.com nor a Lichess username is known. */
export const DEFAULT_PROFILE_NAME = 'Player'

/** What the session says about Lichess: still being read, not connected, or connected as `username`. */
export type LichessIdentity = { kind: 'checking' } | { kind: 'none' } | { kind: 'connected'; username: string }

/**
 * This copy's local profile (docs/specs/platform-upgrade.md, Part 2.1, owner decision 12). The
 * first time the app finds none, it creates one without asking, named after the Chess.com
 * username set in Settings, else the connected Lichess username, else `DEFAULT_PROFILE_NAME`. Nothing
 * here ever blocks the app: a failed read or creation is tried again on the next start.
 */
export function useLocalProfile(lichess: LichessIdentity) {
  const queryClient = useQueryClient()
  const profileQuery = useQuery({ queryKey: PROFILE_QUERY, queryFn: ({ signal }) => readProfile(signal) })
  const missing = profileQuery.data === null
  // The Chess.com username is kept per connected Lichess account, so it can only be read then.
  const chessComQuery = useQuery({
    queryKey: CHESSCOM_USERNAME_QUERY,
    queryFn: ({ signal }) => requestChessComUsername(signal),
    enabled: missing && lichess.kind === 'connected',
  })
  const name = lichess.kind === 'checking' ? null
    : lichess.kind === 'none' ? DEFAULT_PROFILE_NAME
      : chessComQuery.isPending ? null
        : chessComQuery.data ?? lichess.username
  const creating = useRef(false)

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
