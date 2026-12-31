// The Explorer's buttons for Woodpecker, beside the step buttons: a new set, the board's side, and the
// settings (docs/specs/woodpecker-method.md, "The page").
import { useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import { BoardButton } from '../../shared/chess/BoardButton'
import { useBoardPopover } from '../../shared/ui/useBoardPopover'
import { FeatureRating } from './FeatureRating'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import styles from './Woodpecker.module.css'
import { createWoodpeckerSet, WOODPECKER_QUERY, type Woodpecker, type WoodpeckerEntry } from './woodpeckerApi'
import { startFailureText } from './woodpeckerText'

export function WoodpeckerButtons({ entry, overview, within, onFlip, onReplaced, onSessionFailure }: {
  entry: WoodpeckerEntry
  overview: Woodpecker
  /** The element that holds the buttons and the box that opens above them. */
  within: HTMLElement | null
  /** Null while there is no board to turn. */
  onFlip: (() => void) | null
  /** A new set took the place of the unfinished one. */
  onReplaced: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [box, setBox] = useState<'set' | 'settings' | null>(null)
  const id = useId()
  const queryClient = useQueryClient()
  const reload = () => void queryClient.invalidateQueries({ queryKey: WOODPECKER_QUERY })
  const opens = (name: 'set' | 'settings') => ({
    'aria-haspopup': 'dialog' as const, 'aria-expanded': box === name, 'aria-controls': box === name ? id : undefined,
    onClick: () => setBox(box === name ? null : name),
  })
  const close = () => setBox(null)
  // Start makes a kind's first set, and the one after a finished set.
  const replaceable = entry.current !== null && entry.current.status !== 'finished' && overview.library === 'ready'
  return <>
    <BoardButton icon="restart" label="New set" disabled={!replaceable} {...opens('set')} />
    <BoardButton icon="flip" label="Flip board" disabled={onFlip === null} onClick={() => onFlip?.()} />
    <BoardButton icon="settings" label="Settings" {...opens('settings')} />
    {within !== null && box === 'settings' && createPortal(
      <Box id={id} label="Settings" within={within} onClose={close}>
        <FeatureRating feature="woodpecker" name="Woodpecker" onReady={reload} onChanged={reload} />
      </Box>, within)}
    {within !== null && box === 'set' && replaceable && createPortal(
      <Box id={id} label="New set" within={within} onClose={close}>
        <NewSetQuestion entry={entry} overview={overview} onClose={close} onReplaced={onReplaced}
          onSessionFailure={onSessionFailure} />
      </Box>, within)}
  </>
}

/** Opens upwards from the buttons; Escape or a press elsewhere closes it. */
function Box({ id, label, within, onClose, children }: {
  id: string
  label: string
  within: HTMLElement
  onClose: () => void
  children: ReactNode
}) {
  const boxRef = useBoardPopover(id, within, onClose)
  return <section id={id} ref={boxRef} className={styles.box} role="dialog" aria-label={label} tabIndex={-1}>{children}</section>
}

function NewSetQuestion({ entry: { kind }, overview, onClose, onReplaced, onSessionFailure }: {
  entry: WoodpeckerEntry
  overview: Woodpecker
  onClose: () => void
  onReplaced: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const replace = async () => {
    setBusy(true)
    setError(null)
    try {
      await storeResult(queryClient, WOODPECKER_QUERY, await createWoodpeckerSet(kind))
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setBusy(false)
      setError(startFailureText(requestError, kind))
      return
    }
    onReplaced()
  }
  return <>
    <p>
      <strong>End this set?</strong> Its results stay under Results, but you cannot go on with it. The new set has
      puzzles rated {overview.low}–{overview.high - 1}.
    </p>
    <div className={puzzleStyles.playerActions}>
      <button className={puzzleStyles.secondaryButton} type="button" disabled={busy} onClick={onClose}>Keep this set</button>
      <button className={puzzleStyles.dangerButton} type="button" disabled={busy}
        onClick={() => void replace()}>End it and start a new set</button>
    </div>
    {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
  </>
}
