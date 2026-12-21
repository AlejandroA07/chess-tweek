import type { ProfileBody, ProfileProfileResponse } from '../../shared/api/apiTypes'

/**
 * The local profile client (docs/specs/platform-upgrade.md, Parts 2.1 and 2.4): who uses this
 * copy, created without asking on the first start and renamed in Settings.
 */

/** `lichessAccount` is the Lichess account whose imports go into the profile, or null before one is connected. */
export type Profile = ProfileBody

/** The longest name the server accepts, in characters. */
export const MAX_NAME_LENGTH = 40

export const PROFILE_QUERY = ['profile'] as const

export class ProfileRequestError extends Error {
  constructor(readonly kind: 'invalid_name' | 'exists' | 'unavailable') {
    super(`Profile request failed: ${kind}`)
  }
}

/** The profile, or null before the first start has created it. */
export async function readProfile(signal?: AbortSignal): Promise<Profile | null> {
  const response = await fetch('/api/profile', { credentials: 'same-origin', signal })
  if (!response.ok) throw new ProfileRequestError('unavailable')
  return (await response.json() as ProfileProfileResponse).profile
}

/** Creates the profile with `displayName`: 1 to 40 characters, no control characters. */
export async function createProfile(displayName: string): Promise<Profile> {
  const response = await fetch('/api/profile', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  })
  if (response.status === 400) throw new ProfileRequestError('invalid_name')
  if (response.status === 409) throw new ProfileRequestError('exists')
  return readSaved(response)
}

/** Renames the profile: 1 to 40 characters, no control characters. */
export async function renameProfile(displayName: string): Promise<Profile> {
  return parseResponse(await fetch('/api/profile', {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  }))
}

/** Makes the connected Lichess account the one whose imports go into the profile. */
export async function chooseConnectedLichessAccount(): Promise<Profile> {
  return parseResponse(await fetch('/api/profile/lichess-account', { method: 'POST', credentials: 'same-origin' }))
}

async function parseResponse(response: Response): Promise<Profile> {
  if (response.status === 400) throw new ProfileRequestError('invalid_name')
  return readSaved(response)
}

/** The profile a change answers with; the server always sends one. */
async function readSaved(response: Response): Promise<Profile> {
  if (!response.ok) throw new ProfileRequestError('unavailable')
  const { profile } = await response.json() as ProfileProfileResponse
  if (profile === null) throw new ProfileRequestError('unavailable')
  return profile
}
