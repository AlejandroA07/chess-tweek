// Settings → Backups (docs/specs/backup-restore.md): make a backup, and choose one to restore at the next start.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import styles from './AdminPuzzleCorpus.module.css'
import {
  BACKUPS_QUERY,
  BackupRequestError,
  cancelRestore,
  createBackup,
  requestBackups,
  requestRestore,
  type Backup,
  type Backups,
  type RestoreFailure,
} from './backups'
import { storeResult } from '../../shared/api/queryClient'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'

type SessionFailure = 'not_connected' | 'session_unavailable'
type Action = { kind: 'idle' } | { kind: 'backing_up' } | { kind: 'choosing'; backup: string } | { kind: 'saving' }

const restoreFailures: Record<RestoreFailure, string> = {
  backup_missing: 'the backup was no longer there',
  backup_damaged: 'the backup failed its checks',
  backup_newer: 'the backup was made by a newer version of Chess Tweek',
  safety_backup_failed: 'the safety backup of your current data could not be made',
  replace_failed: 'the database file could not be replaced',
}

export function AdminBackups({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: BACKUPS_QUERY, queryFn: ({ signal }) => requestBackups(signal) })
  const lostSession = useReadFailure(query, sessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, lostSession === true)
  const [action, setAction] = useState<Action>({ kind: 'idle' })
  const [error, setError] = useState<string | null>(null)

  const run = async (next: Action, request: () => Promise<Backups>) => {
    setAction(next)
    setError(null)
    try {
      await storeResult(queryClient, BACKUPS_QUERY, await request())
      setAction({ kind: 'idle' })
    } catch (failure: unknown) {
      setAction({ kind: 'idle' })
      if (sessionFailure(failure, onSessionFailure)) return
      setError(actionFailure(failure))
    }
  }
  const busy = action.kind === 'backing_up' || action.kind === 'saving'

  return (
    <section className={styles.panel} aria-labelledby="backups-title">
      <p className={styles.eyebrow}>Your data</p>
      <h2 id="backups-title">Backups</h2>
      <p className={styles.muted}>
        A backup keeps your games, analyses, Own Puzzles, repertoires, notes and all training history on
        this Mac. It leaves out the Lichess Puzzle corpus, which you can download again below.
      </p>

      {view.kind === 'loading' && <p className={styles.muted} aria-live="polite">Loading backups…</p>}

      {view.kind === 'error' && (
        <div role="alert">
          <h3 className={styles.subheading}>Backups could not be loaded</h3>
          <p className={styles.muted}>Check the local backend and try again.</p>
          <div className={styles.actions}>
            <button className={styles.secondaryButton} type="button" onClick={() => void query.refetch()}>
              Try again
            </button>
          </div>
        </div>
      )}

      {view.kind === 'ready' && (
        <>
          <LastRestore backups={view.data} />
          {view.data.pendingRestore !== null && (
            <div className={styles.section} role="status">
              <p className={styles.warningText}>
                The backup from {formatName(view.data.backups, view.data.pendingRestore)} replaces your data the
                next time Chess Tweek starts. Quit Chess Tweek and start it again to restore it.
              </p>
              <div className={styles.actions}>
                <button
                  className={styles.secondaryButton}
                  type="button"
                  disabled={busy}
                  onClick={() => void run({ kind: 'saving' }, cancelRestore)}
                >
                  Cancel restore
                </button>
              </div>
            </div>
          )}
          <div className={styles.actions}>
            <button
              className={styles.primaryButton}
              type="button"
              disabled={busy}
              onClick={() => void run({ kind: 'backing_up' }, createBackup)}
            >
              {action.kind === 'backing_up' ? 'Backing up…' : 'Back up now'}
            </button>
          </div>
          {view.data.backups.length === 0 ? (
            <p className={styles.muted}>No backups yet.</p>
          ) : (
            <BackupTable
              backups={view.data}
              action={action}
              busy={busy}
              onChoose={(backup) => { setError(null); setAction({ kind: 'choosing', backup }) }}
              onKeep={() => setAction({ kind: 'idle' })}
              onRestore={(backup) => void run({ kind: 'saving' }, () => requestRestore(backup))}
            />
          )}
          <p className={styles.muted}>
            The newest {view.data.kept} backups are kept in var/backups, including the safety backup made
            before a restore.
          </p>
          {error && <p className={styles.errorText} role="alert">{error}</p>}
        </>
      )}
    </section>
  )
}

function LastRestore({ backups }: { backups: Backups }) {
  const last = backups.lastRestore
  if (last === null) return null
  const when = formatTime(last.at)
  if (last.failure === null) {
    return (
      <p className={styles.successText} role="status">
        Restored the backup {last.backup} on {when}. Your data from just before is in the safety backup
        {last.safetyBackup === null ? '' : ` ${last.safetyBackup}`}. Download the Lichess Puzzle corpus again
        below to bring back every Puzzle page.
      </p>
    )
  }
  return (
    <p className={styles.errorText} role="alert">
      The restore on {when} did not happen because {restoreFailures[last.failure]}. Your data is as it was.
    </p>
  )
}

function BackupTable({
  backups,
  action,
  busy,
  onChoose,
  onKeep,
  onRestore,
}: {
  backups: Backups
  action: Action
  busy: boolean
  onChoose: (backup: string) => void
  onKeep: () => void
  onRestore: (backup: string) => void
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.muted}>Backups, newest first</caption>
        <thead>
          <tr>
            <th scope="col">Made</th>
            <th scope="col">Kind</th>
            <th scope="col">Size</th>
            <th scope="col">Restore</th>
          </tr>
        </thead>
        <tbody>
          {backups.backups.map((backup) => (
            <tr key={backup.name}>
              <td>{formatTime(backup.createdAt)}</td>
              <td>{backup.beforeRestore ? 'Safety backup before a restore' : 'Backup'}</td>
              <td>{formatBytes(backup.bytes)}</td>
              <td>
                {action.kind === 'choosing' && action.backup === backup.name ? (
                  <div role="group" aria-label={`Restore the backup from ${formatTime(backup.createdAt)}`}>
                    <p className={styles.muted}>
                      Restore this backup the next time Chess Tweek starts? A safety backup of your current
                      data is made first. Afterwards, download the Lichess Puzzle corpus again.
                    </p>
                    <div className={styles.actions}>
                      <button className={styles.primaryButton} type="button" onClick={() => onRestore(backup.name)}>
                        Restore at next start
                      </button>
                      <button className={styles.secondaryButton} type="button" onClick={onKeep}>
                        Keep current data
                      </button>
                    </div>
                  </div>
                ) : backups.pendingRestore === backup.name ? (
                  'Restores at next start'
                ) : (
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={busy}
                    aria-label={`Restore the backup from ${formatTime(backup.createdAt)}…`}
                    onClick={() => onChoose(backup.name)}
                  >
                    Restore…
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function actionFailure(error: unknown) {
  const failure = error instanceof BackupRequestError ? error.failure : null
  if (failure === 'backup_running') return 'A backup is already running. Try again when it finishes.'
  if (failure === 'insufficient_disk') return 'There is not enough free disk space for a backup.'
  if (failure === 'backup_not_found') return 'That backup is no longer there. Choose another one.'
  return 'The backup action could not run. Check the local backend and try again.'
}

function sessionFailure(error: unknown, onSessionFailure: (failure: SessionFailure) => void) {
  if (
    error instanceof BackupRequestError &&
    (error.failure === 'not_connected' || error.failure === 'session_unavailable')
  ) {
    onSessionFailure(error.failure)
    return true
  }
  return false
}

function formatName(backups: Backup[], name: string) {
  const backup = backups.find((candidate) => candidate.name === name)
  return backup === undefined ? name : formatTime(backup.createdAt)
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

function formatBytes(bytes: number) {
  return bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1_000)).toLocaleString('en-US')} kB`
}
