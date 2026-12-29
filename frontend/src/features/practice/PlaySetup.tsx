// What to play: the rating, the time, and the openings the bot plays (docs/specs/bot-games.md).
import { useDeferredValue, useId, useState } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { BOT_RATINGS, ratingText } from './botRatings'
import { MAX_SEARCH, MIN_SEARCH, searchOpenings, type BotHome, type ChosenOpening, type GameSettings } from './playApi'
import { PlayArea } from './PlayArea'
import { highestBeatenText, streakText } from './playText'
import styles from './ThinkingPractice.module.css'

export function PlaySetup({ home, starting, error, onStart }: {
  home: BotHome
  starting: boolean
  error: string | null
  onStart: (settings: GameSettings) => void
}) {
  const { choices, repertoires, ratings } = home
  const streakId = useId()
  const clockId = useId()
  // The last game's settings, so a streak goes on without choosing everything again.
  const [rating, setRating] = useState(home.game?.rating ?? choices.standardRating)
  const [minutes, setMinutes] = useState(home.game?.minutes ?? choices.standardMinutes)
  const [openings, setOpenings] = useState<ChosenOpening[]>(() => (home.game?.openings ?? []).filter((opening) =>
    opening.repertoireId === null || repertoires.some((repertoire) => repertoire.id === opening.repertoireId)))
  const record = ratings.find((entry) => entry.rating === rating)
  const full = openings.length >= choices.maxOpenings
  const has = (id: number) => openings.some((opening) => opening.repertoireId === id)
  const names = openings.flatMap((opening) => opening.name === null ? [] : [opening.name])

  return (
    <PlayArea
      label="Play against Stockfish"
      left={(
        <>
          <section className={styles.panel} aria-labelledby="play-setup-title">
            <h2 id="play-setup-title" className={styles.visuallyHidden}>New game</h2>
            <label className={styles.field}>
              <span>Stockfish&rsquo;s rating</span>
              <select value={rating} aria-describedby={streakId} onChange={(event) => setRating(Number(event.target.value))}>
                {BOT_RATINGS.map((value) => (
                  <option key={value} value={value}>
                    {ratingText(value)}{ratings.some((entry) => entry.rating === value && entry.beaten) ? ' · beaten' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p id={streakId}>{streakText(record, choices.winsToBeat)}.</p>
            <label className={styles.field}>
              <span>Minutes each</span>
              <select value={minutes} aria-describedby={clockId} onChange={(event) => setMinutes(Number(event.target.value))}>
                {choices.minutes.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <p id={clockId}>The clock starts with your first move and keeps running if you leave the page.</p>
            <button className={styles.primaryButton} type="button" disabled={starting}
              onClick={() => onStart({ rating, minutes, openings })}>
              {starting ? 'Starting…' : 'Start the game'}
            </button>
            {error !== null && <p className={styles.error} role="alert">{error}</p>}
          </section>
          <section className={styles.panel} aria-labelledby="play-ratings-title">
            <h2 id="play-ratings-title">Your ratings</h2>
            <p>{highestBeatenText(ratings)}. {choices.winsToBeat} wins in a row beat a rating; a loss or a draw starts the count again.</p>
            {ratings.length > 0 && (
              <table className={styles.commonMovesTable}>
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
          </section>
        </>
      )}
      right={(
        <fieldset className={styles.openings}>
          <legend>Openings Stockfish plays</legend>
          <p>
            You play the other side. With several, each game picks one at random; with none, your side is random.
            Stockfish follows the opening until you leave it.
          </p>
          {repertoires.length > 0 && (
            <>
              {repertoires.map((repertoire) => (
                <label key={repertoire.id} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={has(repertoire.id)}
                    disabled={full && !has(repertoire.id)}
                    onChange={() => setOpenings(has(repertoire.id)
                      ? openings.filter((opening) => opening.repertoireId !== repertoire.id)
                      : [...openings, { repertoireId: repertoire.id, name: null }])}
                  />
                  {repertoire.name} (repertoire, {youPlay(repertoire.botSide)})
                </label>
              ))}
              {repertoires.length > 1 && !repertoires.every((repertoire) => has(repertoire.id)) && (
                <button className={styles.textButton} type="button" onClick={() => setOpenings([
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
                    onClick={() => setOpenings(openings.filter((opening) => opening.name !== name))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <OpeningSearch chosen={names} full={full}
            onChoose={(name) => setOpenings([...openings, { repertoireId: null, name }])} />
        </fieldset>
      )}
    />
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
