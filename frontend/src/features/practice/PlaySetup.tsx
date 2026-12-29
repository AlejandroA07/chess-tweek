// What the next game is played with: the openings on the left, and on the right Stockfish's rating,
// the owner's clock, and the results so far (docs/specs/bot-games.md, "The page").
import { useDeferredValue, useId, useState } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { BOT_RATINGS, FULL_STRENGTH, ratingText, stockfishName } from './botRatings'
import { MAX_SEARCH, MIN_SEARCH, searchOpenings, type BotHome, type ChosenOpening, type GameSettings } from './playApi'
import { clockText, highestBeaten, streakText } from './playText'
import styles from './ThinkingPractice.module.css'

/** Beside the board: the rating at the top, the clock and the results in the middle, the best at the foot. */
export function PlayStanding({ home, settings, locked, counts, ownerMs, running, onChange }: {
  home: BotHome
  settings: GameSettings
  /** A game is under way or over, so its rating and time stay as they are. */
  locked: boolean
  /** False when the game shows the most common moves. */
  counts: boolean
  ownerMs: number
  running: boolean
  onChange: (settings: GameSettings) => void
}) {
  const { choices, ratings } = home
  const streakId = useId()
  const clockId = useId()
  const best = highestBeaten(ratings)
  return (
    <>
      <div className={styles.standingTop}>
        {locked ? <p className={styles.opponent}>{stockfishName(settings.rating)}</p> : (
          <label className={styles.field}>
            <span>Stockfish&rsquo;s rating</span>
            <select value={settings.rating} aria-describedby={streakId}
              onChange={(event) => onChange({ ...settings, rating: Number(event.target.value) })}>
              {BOT_RATINGS.map((value) => (
                <option key={value} value={value}>
                  {ratingText(value)}{ratings.some((entry) => entry.rating === value && entry.beaten) ? ' · beaten' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <p id={streakId}>{streakText(ratings.find((entry) => entry.rating === settings.rating), choices.winsToBeat)}.</p>
        {!counts && <p>This game does not count: it shows the most common moves.</p>}
      </div>
      <div className={styles.standingMiddle}>
        <div className={styles.clock} role="timer" aria-label="Your clock" data-running={running || undefined}>
          {clockText(ownerMs)}
        </div>
        {!locked && (
          <>
            <label className={styles.field}>
              <span>Your minutes</span>
              <select value={settings.minutes} aria-describedby={clockId}
                onChange={(event) => onChange({ ...settings, minutes: Number(event.target.value) })}>
                {choices.minutes.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <p id={clockId}>The game and your clock start with your first move. The clock keeps running if you leave the page.</p>
          </>
        )}
        {ratings.length > 0 && (
          <table className={styles.commonMovesTable}>
            <caption className={styles.visuallyHidden}>Your results at each rating</caption>
            <thead>
              <tr><th scope="col">Rating</th><th scope="col">Won</th><th scope="col">Drawn</th><th scope="col">Lost</th><th scope="col">Streak</th></tr>
            </thead>
            <tbody>
              {[...ratings].reverse().map((entry) => (
                <tr key={entry.rating}>
                  <th scope="row">{ratingText(entry.rating)}{entry.beaten && <small>Beaten</small>}</th>
                  <td>{entry.wins}</td>
                  <td>{entry.draws}</td>
                  <td>{entry.losses}</td>
                  <td>{entry.streak}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className={styles.standingBest}>Highest rating beaten <strong>{best === FULL_STRENGTH ? ratingText(best) : best ?? 0}</strong></p>
    </>
  )
}

/** The openings Stockfish plays; choosing one gives the owner the other side. */
export function PlayOpenings({ home, openings, onChange }: {
  home: BotHome
  openings: ChosenOpening[]
  onChange: (openings: ChosenOpening[]) => void
}) {
  const { choices, repertoires } = home
  const full = openings.length >= choices.maxOpenings
  const has = (id: number) => openings.some((opening) => opening.repertoireId === id)
  const names = openings.flatMap((opening) => opening.name === null ? [] : [opening.name])
  return (
    <fieldset className={styles.openings}>
      <legend>Openings Stockfish plays</legend>
      <p>
        You play the other side, and the board turns to it. With several, each game picks one at random;
        with none, flip the board to play Black. Stockfish follows the opening until you leave it.
      </p>
      {repertoires.length > 0 && (
        <>
          {repertoires.map((repertoire) => (
            <label key={repertoire.id} className={styles.check}>
              <input
                type="checkbox"
                checked={has(repertoire.id)}
                disabled={full && !has(repertoire.id)}
                onChange={() => onChange(has(repertoire.id)
                  ? openings.filter((opening) => opening.repertoireId !== repertoire.id)
                  : [...openings, { repertoireId: repertoire.id, name: null }])}
              />
              {repertoire.name} (repertoire, {youPlay(repertoire.botSide)})
            </label>
          ))}
          {repertoires.length > 1 && !repertoires.every((repertoire) => has(repertoire.id)) && (
            <button className={styles.textButton} type="button" onClick={() => onChange([
              ...repertoires.map((repertoire) => ({ repertoireId: repertoire.id, name: null })),
              ...openings.filter((opening) => opening.name !== null),
            ].slice(0, choices.maxOpenings))}>
              Choose all repertoires
            </button>
          )}
        </>
      )}
      {names.length > 0 && (
        <ul className={styles.openingList} aria-label="Chosen from the opening list">
          {names.map((name) => (
            <li key={name}>
              <span>{name}</span>
              <button className={styles.textButton} type="button" aria-label={`Remove ${name}`}
                onClick={() => onChange(openings.filter((opening) => opening.name !== name))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <OpeningSearch chosen={names} full={full}
        onChoose={(name) => onChange([...openings, { repertoireId: null, name }])} />
    </fieldset>
  )
}

function OpeningSearch({ chosen, full, onChoose }: {
  chosen: string[]
  full: boolean
  onChoose: (name: string) => void
}) {
  const id = useId()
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
      <label className={styles.field} htmlFor={id}>
        <span>Add from the opening list</span>
        <input id={id} type="search" maxLength={MAX_SEARCH} value={text} placeholder="For example London System"
          disabled={full} onChange={(event) => setText(event.target.value)} />
      </label>
      {full && <p>No more openings can be added.</p>}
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
                    aria-label={`Add ${opening.name}`} onClick={() => onChoose(opening.name)}>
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
