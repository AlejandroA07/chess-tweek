// The openings Stockfish can play (docs/specs/bot-games.md, "The openings"): the owner's repertoires
// under the opening each is made for, and the opening list's names.
import { useDeferredValue, useId, useState, type ReactNode } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { BoardIcon } from './GuidedGame'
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
      <Fold label="Repertoires">
        <RepertoireChoice repertoires={repertoires} openings={openings} full={full} max={choices.maxOpenings} onChange={onChange} />
      </Fold>
      <OpeningSearch chosen={names} full={full}
        onChoose={({ name, botSide }) => onChange([...openings, { repertoireId: null, name, botSide }])}>
        {chosen.length > 0 && (
          <ul className={styles.openingList} aria-label="Chosen openings">
            {chosen.map(({ name, botSide, opening }) => (
              <li key={`${opening.repertoireId ?? ''} ${name}`}>
                <span>{name}{botSide !== null && ` (${youPlay(botSide)})`}</span>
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

/** A line that opens what is under it. */
function Fold({ label, inner = false, children }: { label: string; inner?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className={styles.fold} data-inner={inner || undefined}>
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <span>{label}</span>
        <BoardIcon name="down" />
      </button>
      {open && <div id={id} className={styles.foldContent}>{children}</div>}
    </div>
  )
}

/** Each opening the owner has repertoires for, and under it those repertoires. */
function RepertoireChoice({ repertoires, openings, full, max, onChange }: {
  repertoires: BotRepertoire[]
  openings: ChosenOpening[]
  full: boolean
  max: number
  onChange: (openings: ChosenOpening[]) => void
}) {
  if (repertoires.length === 0) return <p>You have no repertoires yet.</p>
  const has = (id: number) => openings.some((opening) => opening.repertoireId === id)
  const names = [...new Set(repertoires.map((repertoire) => repertoire.opening))]
  const choose = ({ id, botSide }: BotRepertoire) => ({ repertoireId: id, name: null, botSide })
  return (
    <>
      {names.map((name) => (
        <Fold key={name} label={name} inner>
          {repertoires.filter((repertoire) => repertoire.opening === name).map((repertoire) => (
            <label key={repertoire.id} className={styles.check}>
              <input
                type="checkbox"
                checked={has(repertoire.id)}
                disabled={full && !has(repertoire.id)}
                onChange={() => onChange(has(repertoire.id)
                  ? openings.filter((chosen) => chosen.repertoireId !== repertoire.id)
                  : [...openings, choose(repertoire)])}
              />
              {repertoire.subname === '' ? 'Main repertoire' : repertoire.subname} ({youPlay(repertoire.botSide)})
            </label>
          ))}
        </Fold>
      ))}
      {repertoires.length > 1 && !repertoires.every((repertoire) => has(repertoire.id)) && (
        <button className={styles.textButton} type="button" onClick={() => onChange([
          ...repertoires.map(choose),
          ...openings.filter((opening) => opening.name !== null),
        ].slice(0, max))}>
          Choose all repertoires
        </button>
      )}
    </>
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
                  <span>{opening.name} ({youPlay(opening.botSide)})</span>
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

function youPlay(botSide: 'white' | 'black') {
  return `you play ${botSide === 'white' ? 'Black' : 'White'}`
}
