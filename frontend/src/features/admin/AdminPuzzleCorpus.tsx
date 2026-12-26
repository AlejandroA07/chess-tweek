import { useState } from 'react'
import { storeResult } from '../../shared/api/queryClient'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import styles from './AdminPuzzleCorpus.module.css'
import { formatBytes, formatNumber } from './corpusFormat'
import { LibraryFilterForm } from './LibraryFilterForm'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  CORPUS_QUERY,
  CorpusRequestError,
  cancelCorpusImport,
  checkCorpusUpdate,
  compactDatabase,
  countUnused,
  removeUnused,
  isActive,
  isStarter,
  requestCorpusStatus,
  startCorpusImport,
  type CorpusCompaction,
  type CorpusImport,
  type CorpusIssue,
  type CorpusStatus,
  type LibraryChoice,
} from '../puzzles/puzzleCorpus'

type LoadState = { kind: 'loading' } | { kind: 'ready'; status: CorpusStatus } | { kind: 'error' }
type Action = 'idle' | 'checking' | 'starting' | 'cancelling' | 'compacting' | 'removing'

const POLL_MS = 1_000

const pausedReasons: Record<string, string> = {
  cancelled: 'You cancelled the import. Saved progress and the downloaded file are kept.',
  interrupted: 'Chess Tweek stopped while the import was running. Saved progress is kept.',
  download_failed: 'The download was interrupted. The bytes already saved are kept.',
  download_incomplete: 'The download ended early. The bytes already saved are kept.',
  insufficient_disk: 'Free disk space ran low. Free some space, then resume.',
  storage_unavailable: 'The local import folder could not be used. Check that var/puzzle-corpus is writable.',
  import_error: 'The import stopped unexpectedly. Saved progress is kept.',
  too_many_rejected: 'Too many records were invalid, so the snapshot was not accepted yet. The downloaded file is kept for a retry.',
  filter_needed: 'The snapshot is downloaded. Choose which Puzzles to keep below; nothing is stored until then.',
  verification_failed: 'Final verification did not match the imported records. The downloaded file is kept for a retry.',
}

const failedReasons: Record<string, string> = {
  replaced: 'You chose other Puzzles to keep, but the new import did not start.',
  source_changed: 'Lichess published a different file during the download, so the partial download was deleted.',
  source_corrupt: 'The downloaded file failed its integrity test and was deleted.',
  checksum_mismatch: 'The downloaded file changed after it was verified and was deleted.',
  source_missing: 'The downloaded file was missing when the import continued.',
  invalid_header: 'The downloaded file is not a Lichess Puzzle export and was deleted.',
  snapshot_too_large: 'The snapshot is larger than Chess Tweek accepts, so it was not imported.',
}

const issueReasons: Record<string, string> = {
  immutable_conflict: 'Different position or solution for a stored ID; stored Puzzle kept',
  duplicate_id: 'Puzzle ID repeated in the snapshot',
  illegal_move_line: 'Illegal move line',
  invalid_position: 'Invalid position',
  malformed_record: 'Malformed record',
  invalid_identity: 'Invalid ID, position, or game link',
}


/** Hands a lost session to the shell; true when the error was one. */
function sessionFailure(
  error: unknown,
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void,
) {
  if (
    error instanceof CorpusRequestError &&
    (error.failure === 'not_connected' || error.failure === 'session_unavailable')
  ) {
    onSessionFailure(error.failure)
    return true
  }
  return false
}

export function AdminPuzzleCorpus({
  onSessionFailure,
}: {
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const queryClient = useQueryClient()
  const corpus = useQuery({
    queryKey: CORPUS_QUERY,
    queryFn: ({ signal }) => requestCorpusStatus(signal),
    // While an import, a compaction or a switch to other stored ratings runs, its progress is read again
    // every POLL_MS. A failed read keeps the
    // last known progress on screen and is tried again on the next tick.
    refetchInterval: (query) => {
      const latest = query.state.data?.latestImport ?? null
      const compacting = isCompacting(query.state.data?.compaction ?? null)
      return compacting || (latest !== null && isActive(latest.phase)) || switching(query.state.data) ? POLL_MS : false
    },
  })
  const lostSession = useReadFailure(corpus, sessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(corpus, lostSession === true, { keepDataOnError: true })
  const state: LoadState = view.kind === 'ready' ? { kind: 'ready', status: view.data } : view
  const [action, setAction] = useState<Action>('idle')
  const [actionError, setActionError] = useState<string | null>(null)

  const runAction = async (kind: Exclude<Action, 'idle'>, filter?: LibraryChoice) => {
    setAction(kind)
    setActionError(null)
    try {
      const status = kind === 'checking'
        ? await checkCorpusUpdate()
        : kind === 'starting'
          ? await startCorpusImport(filter)
          : kind === 'compacting'
            ? await compactDatabase()
            : kind === 'removing'
              ? await removeUnused()
            : await cancelCorpusImport()
      await storeResult(queryClient, CORPUS_QUERY, status)
    } catch (error: unknown) {
      if (sessionFailure(error, onSessionFailure)) return
      setActionError(actionFailure(error, kind, state.kind === 'ready' ? state.status : null))
      if (error instanceof CorpusRequestError && error.failure === 'no_active_import') {
        void corpus.refetch()
      }
    } finally {
      setAction('idle')
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="puzzle-corpus-title">
      <p className={styles.eyebrow}>Puzzle Library</p>
      <h2 id="puzzle-corpus-title">Lichess Puzzle database</h2>
      <p className={styles.muted}>
        Chess Tweek stores the official Lichess Puzzle snapshot (CC0) on this Mac: all of it, or only the
        Puzzles you choose to keep.
        The first download starts by itself. Newer snapshots are downloaded only when you check and import here.
      </p>

      {state.kind === 'loading' && <p className={styles.muted} aria-live="polite">Loading the Puzzle Library status…</p>}

      {state.kind === 'error' && (
        <div role="alert">
          <h3 className={styles.subheading}>Puzzle Library status could not be loaded</h3>
          <p className={styles.muted}>Check the local backend and try again.</p>
          <button className={styles.secondaryButton} type="button" onClick={() => void corpus.refetch()}>
            Try again
          </button>
        </div>
      )}

      {state.kind === 'ready' && (
        <CorpusDetails
          status={state.status}
          action={action}
          onCheck={() => void runAction('checking')}
          onStart={() => void runAction('starting')}
          onCancel={() => void runAction('cancelling')}
          onCompact={() => void runAction('compacting')}
          onRemove={() => void runAction('removing')}
          onFilter={(filter) => void runAction('starting', filter)}
          onSessionFailure={onSessionFailure}
        />
      )}
      {actionError && <p className={styles.error} role="alert">{actionError}</p>}
    </section>
  )
}

function CorpusDetails({
  status,
  action,
  onCheck,
  onStart,
  onCancel,
  onCompact,
  onRemove,
  onFilter,
  onSessionFailure,
}: {
  status: CorpusStatus
  action: Action
  onCheck: () => void
  onStart: () => void
  onCancel: () => void
  onCompact: () => void
  onRemove: () => void
  onFilter: (filter: LibraryChoice) => void
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const latest = status.latestImport
  const active = latest !== null && isActive(latest.phase)
  const resumable = latest !== null && latest.phase === 'paused'
  const choosing = resumable && latest.failureCode === 'filter_needed'
  const firstDownload = status.filter === null && !resumable
  const updateAvailable = status.lastCheck?.updateAvailable === true
  const startReason = active
    ? null
    : resumable
      ? null
      : status.lastCheck === null
        ? 'Check for update first.'
        : updateAvailable
          ? null
            : 'The stored snapshot is already current.'
  const compacting = isCompacting(status.compaction)
  const busy = action !== 'idle' || compacting

  return (
    <>
      <dl className={styles.facts}>
        <div>
          <dt>Stored snapshot</dt>
          <dd>{isStarter(status.stored) ? 'Starter pack' : status.stored ? formatDay(status.stored.snapshotDate) : 'None yet'}</dd>
        </div>
        <div>
          <dt>Puzzles</dt>
          <dd>{status.stored ? formatNumber(status.stored.recordCount) : '0 imported'}</dd>
        </div>
        <div>
          <dt>Database</dt>
          <dd>{formatBytes(status.storage.databaseBytes)}</dd>
        </div>
        <div>
          <dt>Free disk</dt>
          <dd>{formatBytes(status.storage.usableBytes)}</dd>
        </div>
      </dl>

      {isStarter(status.stored) && (
        <p className={styles.muted}>
          These puzzles came with Chess Tweek. The whole library around your rating is downloaded in the background,
          unless you cancel it.
        </p>
      )}
      {status.stored && !isStarter(status.stored) && (
        <p className={styles.provenance}>
          Imported {formatInstant(status.stored.importedAt)} with {status.stored.importerVersion} from{' '}
          <span className={styles.technical}>{status.stored.sourceUrl}</span> · SHA-256{' '}
          <span className={styles.technical}>{status.stored.downloadChecksum}</span>
        </p>
      )}

      <section className={styles.section} aria-labelledby="corpus-update-title">
        <h3 id="corpus-update-title" className={styles.subheading}>Update</h3>
        <p className={styles.muted}>
          Check for update asks Lichess only for the file date and size. Nothing is downloaded until
          you start the import.
        </p>
        {status.lastCheck && (
          <p className={styles.result} role="status">
            Checked {formatInstant(status.lastCheck.checkedAt)}: Lichess snapshot of{' '}
            {formatDay(status.lastCheck.remoteSnapshotDate)} ({formatBytes(status.lastCheck.remoteBytes)}).{' '}
            {status.lastCheck.updateAvailable ? 'An update is available.' : 'You already have this snapshot.'}
          </p>
        )}
        <div className={styles.actions}>
          <button className={styles.secondaryButton} type="button" disabled={busy || active} onClick={onCheck}>
            {action === 'checking' ? 'Checking…' : 'Check for update'}
          </button>
          {active ? (
            <button className={styles.secondaryButton} type="button" disabled={busy} onClick={onCancel}>
              {action === 'cancelling' ? 'Cancelling…' : 'Cancel import'}
            </button>
          ) : !choosing && (
            <button
              className={styles.primaryButton}
              type="button"
              disabled={busy || startReason !== null}
              aria-describedby={startReason ? 'corpus-start-reason' : undefined}
              onClick={onStart}
            >
              {action === 'starting' ? 'Starting…' : resumable ? 'Resume import' : firstDownload ? 'Download' : 'Download and import'}
            </button>
          )}
        </div>
        {startReason && !active && (
          <p id="corpus-start-reason" className={styles.muted}>{startReason}</p>
        )}
        {active && (
          <p className={styles.muted}>Check for update is available again when this import stops.</p>
        )}
        {!active && !resumable && updateAvailable && status.lastCheck && (
          <p className={styles.muted}>
            The import downloads {formatBytes(status.lastCheck.remoteBytes)} and needs about{' '}
            {formatBytes(status.storage.requiredFreeBytes)} of additional free space while it builds
            the library. {firstDownload
              ? 'It keeps the Puzzles around your rating.'
              : 'It keeps the Puzzles you chose below.'}{' '}
            The downloaded file stays on this Mac, so you can change that choice later.
          </p>
        )}
      </section>

      {(status.stored !== null || status.filter !== null || choosing) && (
        <LibraryFilterForm
          status={status}
          disabled={busy || active}
          onApply={onFilter}
          onSessionFailure={onSessionFailure}
        />
      )}

      {status.level.unused.length > 0 && (
        <UnusedPuzzles status={status} disabled={busy || active} removing={action === 'removing'} onRemove={onRemove} />
      )}

      <section className={styles.section} aria-labelledby="corpus-storage-title">
        <h3 id="corpus-storage-title" className={styles.subheading}>Storage</h3>
        <p className={styles.muted}>
          Check and compact tests the whole database for damage, then gives back the space that deleted
          data left behind: about {formatBytes(status.storage.reclaimableBytes)} now. It needs{' '}
          {formatBytes(status.storage.compactFreeBytes)} of free disk space while it runs and can take a few
          minutes. Do not train or change anything until it finishes.
        </p>
        <div className={styles.actions}>
          <button className={styles.secondaryButton} type="button" disabled={busy || active} onClick={onCompact}>
            {action === 'compacting' ? 'Starting…' : 'Check and compact'}
          </button>
        </div>
        {active && <p className={styles.muted}>Check and compact is available when this import stops.</p>}
        <div aria-live="polite">
          {status.compaction && <CompactionState compaction={status.compaction} />}
        </div>
      </section>

      {latest && <ImportSection latest={latest} />}
      {latest && status.issues.length > 0 && <IssueList issues={status.issues} latest={latest} />}
    </>
  )
}

/** What earlier ratings left behind, with the way to give the space back (docs/specs/player-rating.md). */
function UnusedPuzzles({ status, disabled, removing, onRemove }: {
  status: CorpusStatus
  disabled: boolean
  removing: boolean
  onRemove: () => void
}) {
  const ranges = status.level.unused
  const count = useQuery({
    queryKey: ['unused-puzzles', ranges, status.latestImport?.id ?? null],
    queryFn: ({ signal }) => countUnused(signal),
    enabled: !disabled,
  })
  return (
    <section className={styles.section} aria-labelledby="corpus-unused-title">
      <h3 id="corpus-unused-title" className={styles.subheading}>Puzzles you don&rsquo;t use now</h3>
      <p className={styles.muted}>
        Rated {ranges.map((range) => `${range.low}–${range.high - 1}`).join(' and ')}, from an earlier rating
        {count.data && <>: {formatNumber(count.data.puzzles)} puzzles, about {formatBytes(count.data.bytes)}</>}.
        While they stay, going back to that rating takes seconds.
      </p>
      <p className={styles.muted}>
        {status.fileKept || disabled
          ? 'If you need them again after removing them, they come from the Lichess file kept on this Mac.'
          : 'Removing them first downloads the Lichess file again.'}{' '}
        Puzzles you have attempted or that are in your Training Lists always stay.
      </p>
      <div className={styles.actions}>
        <button className={styles.secondaryButton} type="button" disabled={disabled} onClick={onRemove}>
          {removing ? 'Starting…' : 'Remove them'}
        </button>
      </div>
    </section>
  )
}

/** Whether the library is about to follow a new rating; without the kept file that waits for a download. */
function switching(status: CorpusStatus | undefined) {
  return status !== undefined && status.fileKept && !isStarter(status.stored)
    && ((status.level.automatic && status.level.waiting) || status.level.features.some((feature) => feature.waiting))
}

function isCompacting(compaction: CorpusCompaction | null) {
  return compaction !== null && compaction.finishedAt === null
}

function CompactionState({ compaction }: { compaction: CorpusCompaction }) {
  switch (compaction.phase) {
    case 'checking':
      return <Progress label="Checking the database for damage" />
    case 'compacting':
      return <Progress label="Compacting the database" />
    case 'compacted':
      return (
        <p className={styles.successText}>
          <strong>Checked and compacted.</strong> No damage found. The database went from{' '}
          {formatBytes(compaction.bytesBefore)} to {formatBytes(compaction.bytesAfter ?? compaction.bytesBefore)}.
        </p>
      )
    case 'damaged':
      return (
        <p className={styles.errorText}>
          <strong>The database is damaged.</strong> It was not compacted or changed. Restore a backup from
          Backups above.
        </p>
      )
    case 'failed':
      return (
        <p className={styles.warningText}>
          <strong>Not compacted.</strong> Your data is as it was. Try again when nothing else is running.
        </p>
      )
  }
}

function ImportSection({ latest }: { latest: CorpusImport }) {
  return (
    <section className={styles.section} aria-labelledby="corpus-import-title">
      <h3 id="corpus-import-title" className={styles.subheading}>
        {latest.phase === 'verified' ? 'Last import' : `Import of the ${formatDay(latest.snapshotDate)} snapshot`}
      </h3>
      <div aria-live="polite">
        <ImportState latest={latest} />
      </div>
      <p className={styles.counts}>
        {formatNumber(latest.processedRecords)} records read · {formatNumber(latest.insertedPuzzles)} new ·{' '}
        {formatNumber(latest.updatedPuzzles)} updated · {formatNumber(latest.unchangedPuzzles)} unchanged ·{' '}
        {formatNumber(latest.rejectedRecords)} rejected · {formatNumber(latest.conflictingRecords)} conflicts
        {latest.filteredRecords > 0 && <> · {formatNumber(latest.filteredRecords)} outside your choice</>}
        {latest.phase === 'verified' && (
          <>
            {' '}· {formatNumber(latest.removedPuzzles)} removed · {formatNumber(latest.retainedPuzzles)} kept
            because your work references them
          </>
        )}
      </p>
    </section>
  )
}

function ImportState({ latest }: { latest: CorpusImport }) {
  switch (latest.phase) {
    case 'downloading':
      return (
        <Progress
          label={`Downloading ${formatBytes(latest.downloadedBytes)} of ${formatBytes(latest.sourceBytes)}`}
          value={latest.downloadedBytes}
          max={latest.sourceBytes}
        />
      )
    case 'importing':
      return (
        <Progress
          label={`Importing and validating Puzzles · ${percent(latest.consumedBytes, latest.sourceBytes)} of the file read`}
          value={latest.consumedBytes}
          max={latest.sourceBytes}
        />
      )
    case 'finalizing':
      return <Progress label="Removing Puzzles that are not in this import and verifying the library" />
    case 'paused':
      return (
        <p className={styles.warningText}>
          <strong>Paused.</strong> {pausedReasons[latest.failureCode ?? ''] ?? 'Saved progress is kept.'}{' '}
          {latest.failureCode !== 'filter_needed' && 'Resume import continues where it stopped.'}
        </p>
      )
    case 'failed':
      return (
        <p className={styles.errorText}>
          <strong>Not imported.</strong> {failedReasons[latest.failureCode ?? ''] ?? 'The snapshot was not accepted.'}{' '}
          Your existing Puzzles and progress are unchanged. Check for update to start again.
        </p>
      )
    case 'verified':
      return (
        <p className={styles.successText}>
          <strong>Verified.</strong> Completed {latest.completedAt ? formatInstant(latest.completedAt) : ''}.{' '}
          {latest.sourceDeleted ? 'The downloaded file was deleted.' : 'The downloaded file is kept.'}
        </p>
      )
  }
}

function Progress({ label, value, max }: { label: string; value?: number; max?: number }) {
  return (
    <div className={styles.progress}>
      <p>{label}</p>
      <progress aria-label={label} value={value} max={max} />
    </div>
  )
}

function IssueList({ issues, latest }: { issues: CorpusIssue[]; latest: CorpusImport }) {
  const total = latest.rejectedRecords + latest.conflictingRecords
  return (
    <section className={styles.section} aria-labelledby="corpus-issues-title">
      <h3 id="corpus-issues-title" className={styles.subheading}>Records not imported</h3>
      <p className={styles.muted}>
        Showing {issues.length} of {formatNumber(total)}. Conflicts never replace a stored position
        or solution.
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Record</th>
              <th scope="col">Puzzle ID</th>
              <th scope="col">Type</th>
              <th scope="col">Reason</th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue) => (
              <tr key={issue.recordNumber}>
                <td>{formatNumber(issue.recordNumber)}</td>
                <td className={styles.technical}>{issue.externalId ?? 'Unreadable'}</td>
                <td>{issue.kind === 'conflict' ? 'Conflict' : 'Rejected'}</td>
                <td>{issueReasons[issue.reason] ?? readable(issue.reason)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function actionFailure(error: unknown, action: Action, status: CorpusStatus | null) {
  const failure = error instanceof CorpusRequestError ? error.failure : null
  switch (failure) {
    case 'update_check_failed':
      return 'Lichess could not be reached for the file details. Nothing changed; try again later.'
    case 'import_running':
      return 'An import is already running.'
    case 'compaction_running':
      return 'The database is being checked and compacted. Try again when it finishes.'
    case 'no_update_available':
      if (action === 'removing') return 'Nothing was removed: the Lichess file could not be found. Try again later.'
      return 'No update is available. Check for update first.'
    case 'insufficient_disk':
      if (action === 'compacting') {
        return `There is not enough free disk space. Compacting needs ${
          formatBytes(status?.storage.compactFreeBytes ?? 0)} free.`
      }
      return `There is not enough free disk space. The import needs the download plus about ${
        formatBytes(status?.storage.requiredFreeBytes ?? 0)} free.`
    case 'filter_needed':
      return 'Choose which Puzzles to keep first.'
    case 'no_active_import':
      return 'The import had already stopped.'
    default:
      return 'The Puzzle Library action could not run. Check the local backend and try again.'
  }
}

function readable(code: string) {
  const words = code.replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function percent(value: number, max: number) {
  return max <= 0 ? '0%' : `${Math.min(100, Math.floor((value / max) * 100))}%`
}

function formatDay(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`))
}

function formatInstant(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}
