import { useEffect, useState } from 'react'
import { DashboardCards, connectedStatus, settleCardStatus, type CardStatus } from './DashboardCards'
import { ExplorerRequestError, StudyRequestError, fetchNoteIndex, fetchSources, type NoteEntry } from './openingExplorer'
import { loadRepertoires, REPERTOIRES, RepertoireRequestError, type RepertoireList } from './repertoireApi'
import type { ConnectionState } from './thinkingPracticeParts'

export const OPENINGS_HOME = '#/openings'
export const EXPLORER = '#/openings/explore'
export const MY_OPENINGS = '#/openings/mine'
export const STUDIES = '#/openings/studies'

/** The Openings sub-menu, in the dashboard's card order. */
export const OPENINGS_SECTIONS: { label: string; href: string }[] = [
  { label: 'Openings Dashboard', href: OPENINGS_HOME },
  { label: 'Explorer', href: EXPLORER },
  { label: 'My Openings', href: MY_OPENINGS },
  { label: 'Studies', href: STUDIES },
  { label: 'Repertoires', href: REPERTOIRES },
]

/** The Openings page of a hash that is not an explorer, study, or playthrough route, or null. */
export function openingsPage(hash: string): 'home' | 'mine' | 'studies' | null {
  if (hash === OPENINGS_HOME) return 'home'
  if (hash === MY_OPENINGS) return 'mine'
  if (hash === STUDIES) return 'studies'
  return null
}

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

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const settle = <T,>(request: Promise<T>, set: (status: CardStatus) => void, text: (value: T) => string) =>
      settleCardStatus(request, set, text, sessionFailure, onSessionFailure)
    settle(fetchNoteIndex(controller.signal), setNotes, notesText)
    settle(fetchSources(controller.signal), setStudies, (sources) => studiesText(sources.studies.length, sources.limit))
    settle(loadRepertoires(controller.signal), setRepertoires, repertoiresText)
    return () => controller.abort()
  }, [connected, onSessionFailure])

  return (
    <DashboardCards
      label="Openings areas"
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

export function notesText(entries: readonly NoteEntry[]) {
  if (entries.length === 0) return 'No notes yet'
  const positions = entries.length === 1 ? '1 position with notes' : `${entries.length} positions with notes`
  const openings = new Set(entries.flatMap((entry) => entry.opening === null ? [] : [entry.opening])).size
  if (openings === 0) return positions
  return `${positions} in ${openings === 1 ? '1 opening' : `${openings} openings`}`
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
