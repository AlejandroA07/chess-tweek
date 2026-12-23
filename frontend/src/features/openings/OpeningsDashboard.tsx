import { useEffect, useState } from 'react'
import { DashboardCards, connectedStatus, settleCardStatus, type CardStatus } from '../../shared/ui/DashboardCards'
import { ExplorerRequestError, StudyRequestError, fetchNoteIndex, fetchSources } from './openingExplorer'
import { loadRepertoires, REPERTOIRES, RepertoireRequestError, type RepertoireList } from './repertoireApi'
import type { ConnectionState } from '../practice/thinkingPracticeParts'
import { EXPLORER, MY_OPENINGS, STUDIES } from './openingsRoutes'

export { notesText } from './dashboardText'
import { notesText } from './dashboardText'
export { EXPLORER, MY_OPENINGS, OPENINGS_HOME, OPENINGS_SECTIONS, openingsPage, STUDIES } from './openingsRoutes'

type SessionFailure = 'not_connected' | 'session_unavailable'

const LOADING: CardStatus = { kind: 'loading' }

/**
 * The Openings Dashboard: the explorer, the owner's noted positions, and the saved Lichess studies.
 * Notes and studies need the Lichess connection, so nothing is requested without it.
 */
export function OpeningsDashboard({
  connectionState,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const connected = connectionState === 'connected'
  const [notes, setNotes] = useState<CardStatus>(LOADING)
  const [studies, setStudies] = useState<CardStatus>(LOADING)
  const [repertoires, setRepertoires] = useState<CardStatus>(LOADING)

  // Raised by Try again: every status is read once more.
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const settle = <T,>(request: Promise<T>, set: (status: CardStatus) => void, text: (value: T) => string) =>
      settleCardStatus(request, set, text, sessionFailure, onSessionFailure)
    settle(fetchNoteIndex(controller.signal), setNotes, notesText)
    settle(fetchSources(controller.signal), setStudies, (sources) => studiesText(sources.studies.length, sources.limit))
    settle(loadRepertoires(controller.signal), setRepertoires, repertoiresText)
    return () => controller.abort()
  }, [connected, onSessionFailure, attempt])

  return (
    <DashboardCards
      onRetry={connected ? () => setAttempt((count) => count + 1) : undefined}
      label="Openings areas"
      heading="Openings areas"
      disconnectedText="Connect Lichess to explore openings"
      cards={[
        {
          title: 'Explorer',
          detail: 'What masters, Lichess players, and you have played from any position, with your notes, Study this variation, and a playthrough against Stockfish.',
          href: EXPLORER,
          status: connectedStatus(connectionState, { kind: 'ready', text: 'Masters, Lichess, and your own games' }),
        },
        {
          title: 'My Openings',
          detail: 'The positions you keep notes on, grouped by opening. Starter notes for the London System and the Caro-Kann Defense come with Chess Tweek; edit, hide, or restore them.',
          href: MY_OPENINGS,
          status: connectedStatus(connectionState, notes),
        },
        {
          title: 'Studies',
          detail: 'Public Lichess studies, attached to the positions they cover. Each is downloaded only when you add or refresh it, kept on this computer, and belongs to its author.',
          href: STUDIES,
          status: connectedStatus(connectionState, studies),
        },
        {
          title: 'Repertoires',
          detail: 'Your prepared moves for each opening you play, starting with the London System and the Caro-Kann Defense. See the gaps that club players at your level will test, import and export PGN.',
          href: REPERTOIRES,
          status: connectedStatus(connectionState, repertoires),
        },
      ]}
    />
  )
}

/** A lost or unavailable session from either kind of request, or null for any other failure. */
function sessionFailure(error: unknown): SessionFailure | null {
  if (error instanceof RepertoireRequestError) {
    return error.code === 'not_connected' || error.code === 'session_unavailable' ? error.code : null
  }
  const failure = error instanceof ExplorerRequestError || error instanceof StudyRequestError ? error.failure : null
  return failure !== null && (failure.kind === 'not_connected' || failure.kind === 'session_unavailable')
    ? failure.kind
    : null
}

export function studiesText(saved: number, limit: number) {
  return saved === 0 ? 'No studies saved yet' : `${saved} of ${limit} studies saved`
}

export function repertoiresText(list: RepertoireList) {
  const count = list.repertoires.length
  if (count === 0) return 'No repertoires yet'
  const moves = list.repertoires.reduce((sum, repertoire) => sum + repertoire.moveCount, 0)
  return `${count === 1 ? '1 repertoire' : `${count} repertoires`} with ${moves === 1 ? '1 prepared move' : `${moves.toLocaleString()} prepared moves`}`
}
