// The openings Stockfish can play (docs/specs/bot-games.md, "The openings"): the owner's repertoires
// under the opening each is made for, and the opening list's names.
import { useDeferredValue, useId, useState, type ReactNode } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { BoardIcon } from '../../shared/chess/BoardButton'
import { MAX_SEARCH, MIN_SEARCH, searchOpenings, type BotHome, type BotRepertoire, type ChosenOpening, type NamedOpening } from './playApi'
import styles from './ThinkingPractice.module.css'

/** Choosing an opening gives the owner the other side. */
export function PlayOpenings({ home, openings, disabled, onChange }: {
  home: BotHome
  openings: ChosenOpening[]
  disabled: boolean
  onChange: (openings: ChosenOpening[]) => void
}) {
  const { choices, repertoires } = home
  const full = openings.length >= choices.maxOpenings
  const names = openings.flatMap((opening) => opening.name === null ? [] : [opening.name])
  const chosen = openings.flatMap((opening) => {
    const from = opening.name === null
      ? repertoires.find((repertoire) => repertoire.id === opening.repertoireId)
      : { name: opening.name, botSide: opening.botSide }
    return from === undefined ? [] : [{ name: from.name, botSide: from.botSide, opening }]
  })
  return (
    <fieldset className={styles.openings} disabled={disabled}>
      <legend>Choose an opening for Stockfish</legend>
      <RepertoireChoice repertoires={repertoires} openings={openings} max={choices.maxOpenings} onChange={onChange} />
      <OpeningSearch chosen={names} full={full}
        onChoose={({ name, botSide }) => onChange([...openings, { repertoireId: null, name, botSide }])}>
        {chosen.length > 0 && (
          <ul className={styles.openingList} aria-label="Chosen openings">
            {chosen.map(({ name, botSide, opening }) => (
              <li key={`${opening.repertoireId ?? ''} ${name}`}>
                <span>{name}{botSide !== null && ` (${playedBy(botSide)})`}</span>
                <button className={styles.textButton} type="button" aria-label={`Remove ${name}`}
                  onClick={() => onChange(openings.filter((other) => other !== opening))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </OpeningSearch>
    </fieldset>
  )
}

/** A checkbox beside its name; with `children`, the name opens what is under it. */
function OpeningRow({ label, about, repertoires, openings, max, onChange, children }: {
  label: string
  /** What the checkbox chooses, where its name alone does not say. */
  about?: string
  /** The repertoires the checkbox stands for. */
  repertoires: BotRepertoire[]
  openings: ChosenOpening[]
  max: number
  onChange: (openings: ChosenOpening[]) => void
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const isChosen = ({ id: repertoireId }: BotRepertoire) => openings.some((opening) => opening.repertoireId === repertoireId)
  const missing = repertoires.filter((repertoire) => !isChosen(repertoire))
  const some = missing.length < repertoires.length
  const all = some && missing.length === 0
  const full = openings.length >= max
  const turn = () => onChange(all || full
    ? openings.filter((opening) => !repertoires.some((repertoire) => repertoire.id === opening.repertoireId))
    : [...openings, ...missing.map((repertoire) => ({ repertoireId: repertoire.id, name: null, botSide: repertoire.botSide }))].slice(0, max))
  const box = (
    <input
      type="checkbox"
      aria-label={about}
      checked={all}
      ref={(input) => { if (input !== null) input.indeterminate = some && !all }}
      disabled={repertoires.length === 0 || (full && !some)}
      onChange={turn}
    />
  )
  if (children === undefined) return <label className={styles.openingRow}>{box}<span>{label}</span></label>
  return (
    <div className={styles.fold}>
      <div className={styles.openingRow}>
        {box}
        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
          <span>{label}</span>
          <BoardIcon name="down" />
        </button>
      </div>
      {open && <div id={id} className={styles.foldContent}>{children}</div>}
    </div>
  )
}

/** Repertoires, under it each opening the owner has some for, and under each opening its repertoires. */
function RepertoireChoice({ repertoires, ...choice }: {
  repertoires: BotRepertoire[]
  openings: ChosenOpening[]
  max: number
  onChange: (openings: ChosenOpening[]) => void
}) {
  const names = [...new Set(repertoires.map((repertoire) => repertoire.opening))]
  return (
    <OpeningRow label="Repertoires" about="All repertoires" repertoires={repertoires} {...choice}>
      {names.length === 0 && <p>You have no repertoires yet.</p>}
      {names.map((name) => {
        const under = repertoires.filter((repertoire) => repertoire.opening === name)
        return (
          <OpeningRow key={name} label={name} about={`All repertoires of ${name}`} repertoires={under} {...choice}>
            {under.map((repertoire) => (
              <OpeningRow key={repertoire.id} repertoires={[repertoire]} {...choice}
                label={`${repertoire.subname === '' ? 'Main repertoire' : repertoire.subname} (${playedBy(repertoire.botSide)})`} />
            ))}
          </OpeningRow>
        )
      })}
    </OpeningRow>
  )
}

function OpeningSearch({ chosen, full, onChoose, children }: {
  chosen: string[]
  full: boolean
  onChoose: (opening: NamedOpening) => void
  /** What stands between the field and what it finds. */
  children: ReactNode
}) {
  const [text, setText] = useState('')
  const search = useDeferredValue(text.trim())
  const ready = search.length >= MIN_SEARCH
  const found = useQuery({
    queryKey: ['bot-games', 'openings', search],
    queryFn: ready ? ({ signal }) => searchOpenings(search, signal) : skipToken,
    staleTime: Infinity,
  })
  return (
    <>
      <div className={styles.field}>
        <input type="search" aria-label="Search openings" maxLength={MAX_SEARCH} value={text} placeholder="Search openings"
          disabled={full} onChange={(event) => setText(event.target.value)} />
      </div>
      {full && <p>No more openings can be added.</p>}
      {children}
      {ready && !full && (
        <div className={styles.openingResults} aria-live="polite">
          {found.isError && !found.isFetching && (
            <p className={styles.error} role="alert">
              The opening list could not be searched.{' '}
              <button className={styles.textButton} type="button" onClick={() => void found.refetch()}>Try again</button>
            </p>
          )}
          {found.data?.length === 0 && <p>No opening has that name.</p>}
          {found.data !== undefined && found.data.length > 0 && (
            <ul className={styles.openingList} aria-label="Openings found">
              {found.data.map((opening) => (
                <li key={opening.name}>
                  <span>{opening.name} ({playedBy(opening.botSide)})</span>
                  <button className={styles.textButton} type="button" disabled={chosen.includes(opening.name)}
                    aria-label={`Add ${opening.name}`} onClick={() => onChoose(opening)}>
                    {chosen.includes(opening.name) ? 'Added' : 'Add'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
}

function playedBy(side: 'white' | 'black') {
  return `played by ${side === 'white' ? 'White' : 'Black'}`
}
