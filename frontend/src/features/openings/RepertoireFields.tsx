import { useId } from 'react'
import { NAME_MAX_LENGTH, REPERTOIRE_NOTE_MAX_LENGTH, SUBNAME_MAX_LENGTH, type RepertoireTitle } from './repertoireApi'

/** A repertoire's name, the owner's subname and their note. */
export function TitleFields({ name, subname, note, onName, onSubname, onNote }: RepertoireTitle & {
  onName: (value: string) => void
  onSubname: (value: string) => void
  onNote: (value: string) => void
}) {
  const id = useId()
  return <>
    <label htmlFor={`${id}-name`}>Name</label>
    <input id={`${id}-name`} value={name} maxLength={NAME_MAX_LENGTH} required placeholder="Named after the opening you play" onChange={(event) => onName(event.target.value)} />
    <label htmlFor={`${id}-subname`}>Your subname (optional)</label>
    <input id={`${id}-subname`} value={subname} maxLength={SUBNAME_MAX_LENGTH} onChange={(event) => onSubname(event.target.value)} />
    <label htmlFor={`${id}-note`}>Note (optional)</label>
    <textarea id={`${id}-note`} value={note} maxLength={REPERTOIRE_NOTE_MAX_LENGTH} rows={3} onChange={(event) => onNote(event.target.value)} />
  </>
}
