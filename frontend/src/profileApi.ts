import { isRecord, isText } from './jsonChecks'

/**
 * The local profile client (docs/specs/platform-upgrade.md, Part 2.1): who uses this copy,
 * created on first start with a name.
 */

export type Profile = { displayName: string; createdAt: string }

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
  const body: unknown = await response.json()
  if (!isRecord(body) || !('profile' in body)) throw new ProfileRequestError('unavailable')
  return body.profile === null ? null : parseProfile(body.profile)
}

/** Creates the profile with `displayName`, which `isValidName` accepts. */
export async function createProfile(displayName: string): Promise<Profile> {
  const response = await fetch('/api/profile', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  })
  if (response.status === 400) throw new ProfileRequestError('invalid_name')
  if (response.status === 409) throw new ProfileRequestError('exists')
  if (!response.ok) throw new ProfileRequestError('unavailable')
  const body: unknown = await response.json()
  if (!isRecord(body)) throw new ProfileRequestError('unavailable')
  return parseProfile(body.profile)
}

/** The server's rule: 1 to 40 characters once surrounding spaces are removed, no control characters. */
export function isValidName(name: string): boolean {
  const characters = [...name.trim()]
  return characters.length > 0 && characters.length <= MAX_NAME_LENGTH && !characters.some(isControl)
}

/** A control character, as Java's `Character.isISOControl` defines it. */
function isControl(character: string): boolean {
  const code = character.codePointAt(0) ?? 0
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f)
}

function parseProfile(value: unknown): Profile {
  if (!isRecord(value) || !isText(value.displayName, 4 * MAX_NAME_LENGTH) || !isText(value.createdAt, 64)) {
    throw new ProfileRequestError('unavailable')
  }
  return { displayName: value.displayName, createdAt: value.createdAt }
}
