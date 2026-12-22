// The owner's backups (docs/specs/backup-restore.md). Responses are generated from the backend (spec 5.4).
import type { BackupResponse, BackupsResponse, RestoreFailure as RestoreFailureResponse } from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'

export const BACKUPS_QUERY = ['backups'] as const

export type Backups = BackupsResponse
export type Backup = BackupResponse
export type RestoreFailure = RestoreFailureResponse

export type BackupFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'backup_running'
  | 'insufficient_disk'
  | 'backup_not_found'
  | 'backup_unavailable'

export class BackupRequestError extends Error {
  constructor(readonly failure: BackupFailure) {
    super(failure)
  }
}

export async function requestBackups(signal: AbortSignal): Promise<Backups> {
  return send('/api/backups', { method: 'GET', signal })
}

export async function createBackup(): Promise<Backups> {
  return send('/api/backups', { method: 'POST' })
}

/** Chooses the backup that replaces the database the next time Chess Tweek starts. */
export async function requestRestore(backup: string): Promise<Backups> {
  return send('/api/backups/restore', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ backup }),
  })
}

export async function cancelRestore(): Promise<Backups> {
  return send('/api/backups/restore', { method: 'DELETE' })
}

const KNOWN: readonly BackupFailure[] = [
  'session_unavailable', 'backup_running', 'insufficient_disk', 'backup_not_found',
]

async function send(url: string, init: RequestInit): Promise<Backups> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...init.headers },
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') throw new BackupRequestError('not_connected')
    const known = KNOWN.find((failure) => failure === error)
    throw new BackupRequestError(known ?? 'backup_unavailable')
  }
  return await response.json() as Backups
}
