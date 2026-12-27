import { useId, useState } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import panelStyles from '../../shared/ui/Panel.module.css'
import { routePath } from '../../shared/ui/routePath'
import { OpeningInfo } from './OpeningInfo'
import { MY_OPENINGS } from './openingsRoutes'
import { createRepertoire, trainHref, type RepertoireColor } from './repertoireApi'
import { TitleFields } from './RepertoireFields'
import { RepertoireLibrary } from './RepertoireLibrary'
import { colorName, failureText, NO_OPENING, otherFailure, positionAt, repertoireLabel, type OnSessionFailure } from './repertoireText'
import { MAX_LINE } from './repertoireTraining'
import { useGameLine, useRepertoireLibrary } from './useRepertoires'
import styles from './Openings.module.css'
import own from './Repertoires.module.css'

/**
 * The Repertoires page (docs/specs/my-repertoires.md): the opening on the left, a board on which the
 * owner plays a new repertoire for both sides, and their openings with their repertoires on the
 * right. The name follows the opening on the board until they write their own.
 */
export function RepertoireStudio({ start, onSessionFailure }: { start: string[]; onSessionFailure: OnSessionFailure }) {
  const openingId = useId()
  const queryClient = useQueryClient()
  const library = useRepertoireLibrary(onSessionFailure)
  const [open, setOpen] = useState<string | null>(null)
  const [moves, setMoves] = useState<string[]>([])
  // The move of the line the board shows, counted from the repertoire's start.
  const [cursor, setCursor] = useState(0)
  const [ownName, setOwnName] = useState<string | null>(null)
  const [subname, setSubname] = useState('')
  const [note, setNote] = useState('')
  const [ownColor, setOwnColor] = useState<RepertoireColor | null>(null)
  const [opening, setOpening] = useState(NO_OPENING)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [created, setCreated] = useState<{ id: number; label: string } | null>(null)

  const all = [...start, ...moves]
  const { line, settled, failed } = useGameLine(all, onSessionFailure)
  const shown = line === null ? null : positionAt(line, start.length + cursor)
  const startFen = line === null ? null : positionAt(line, start.length)
  // The side to move at the start is usually the repertoire's opponent: after 1.e4 it is Black's repertoire.
  const color = ownColor ?? (start.length > 0 && startFen?.split(' ')[1] === 'b' ? 'black' : 'white')
  const name = ownName ?? line?.opening ?? ''
  const cards = library.saved.query.data
  const list = library.query.data
  const full = list !== undefined && list.repertoires.length >= list.limit

  const save = async () => {
    if (name.trim() === '' || !settled) return
    setBusy(true)
    setMessage(null)
    try {
      const { repertoire } = await createRepertoire({ name: name.trim(), subname: subname.trim(), note: note.trim() }, color, start, moves)
      if (opening !== NO_OPENING) {
        library.saved.change((saved) => saved.map((card) =>
          card.key === opening ? { ...card, repertoires: [...card.repertoires, repertoire.id] } : card))
      }
      setCreated({ id: repertoire.id, label: repertoireLabel(repertoire) })
      setOpen(opening)
      setMoves([])
      setCursor(0)
      setOwnName(null)
      setSubname('')
      setNote('')
      setOwnColor(null)
      await queryClient.invalidateQueries({ queryKey: queryKeys.openingRepertoires })
    } catch (error: unknown) {
      const code = otherFailure(error, onSessionFailure)
      if (code !== null) setMessage(failureText(code))
    } finally {
      setBusy(false)
    }
  }

  return <div className={own.studio}>
    <OpeningInfo line={line} moves={start.length + cursor}>
      {moves.length === 0 && <p className={panelStyles.muted}>Play moves for both sides to make a repertoire.</p>}
    </OpeningInfo>
    <div className={`${styles.boardColumn} ${own.studioBoard}`} data-active-board>
      {failed && <p role="alert">This line could not be opened. Take back the last move or start again.</p>}
      {shown !== null && <InteractiveChessBoard
        fen={shown}
        orientation={color}
        label={`New repertoire: ${shown.split(' ')[1] === 'w' ? 'White' : 'Black'} to move`}
        disabled={!settled || busy || all.length >= MAX_LINE}
        solution={null}
        initialLastMove={line?.moves[start.length + cursor - 1]?.uci ?? null}
        onMove={(uci) => {
          setMoves([...moves.slice(0, cursor), uci])
          setCursor(cursor + 1)
          setCreated(null)
        }}
        navigation={{
          atStart: cursor === 0,
          atEnd: cursor >= moves.length,
          onStep: (step) => setCursor(step === 'start' ? 0 : step === 'back' ? cursor - 1 : step === 'forward' ? cursor + 1 : moves.length),
        }}
      />}
      {moves.length > 0 && <div className={styles.boardControls}>
        <button type="button" onClick={() => {
          setMoves(moves.slice(0, -1))
          setCursor(Math.min(cursor, moves.length - 1))
        }}>Take back the last move</button>
      </div>}
      {created !== null && <p role="status" className={own.positionStatus} data-kind="ready">
        Saved {created.label}. <Link className={styles.studyLink} to={routePath(trainHref({ kind: 'repertoire', id: created.id }))}>Train it</Link>
      </p>}
      {all.length > 0 && created === null && <form className={`${panelStyles.panel} ${own.form}`} aria-label="Save this repertoire" onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}>
        <TitleFields name={name} subname={subname} note={note} onName={setOwnName} onSubname={setSubname} onNote={setNote} />
        {cards !== undefined && cards.length === 0
          ? <p className={panelStyles.muted}>You have no openings yet. Save this now, and connect it after adding one in <Link to={routePath(MY_OPENINGS)}>My Openings</Link>.</p>
          : <>
            <label htmlFor={openingId}>Connect to an opening</label>
            <select id={openingId} className={own.connect} value={opening} onChange={(event) => setOpening(event.target.value)}>
              <option value={NO_OPENING}>No opening chosen</option>
              {cards?.map((card) => <option key={card.key} value={card.key}>{card.name}</option>)}
            </select>
          </>}
        <fieldset className={styles.choice}>
          <legend>You play</legend>
          {(['white', 'black'] as const).map((value) => <label key={value}>
            <input type="radio" name="repertoire-color" value={value} checked={color === value} onChange={() => setOwnColor(value)} />
            {colorName(value)}
          </label>)}
        </fieldset>
        {message !== null && <p role="alert">{message}</p>}
        {full && <p className={panelStyles.muted}>You have the most repertoires Chess Tweek keeps. Delete one to make another.</p>}
        <div className={styles.noteActions}>
          <button type="submit" className={styles.primaryButton} disabled={busy || full || !settled}>
            {busy ? 'Saving…' : 'Save repertoire'}
          </button>
        </div>
      </form>}
    </div>
    <RepertoireLibrary library={library} open={open} onOpen={setOpen} />
  </div>
}
