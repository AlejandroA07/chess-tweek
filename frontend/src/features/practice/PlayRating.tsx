// Stockfish's rating in a box like the timer's, green once it is beaten and red until then
// (docs/specs/bot-games.md, "The rating").
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { BOT_RATINGS, FULL_STRENGTH, LOWEST_RATING, RATING_STEP, ratingText } from './botRatings'
import type { BotRating } from './playApi'
import { PlaySteps } from './PlaySteps'
import styles from './ThinkingPractice.module.css'

/** The highest at the top, so that up is stronger in the list as it is on the arrows. */
const HIGHEST_FIRST = [...BOT_RATINGS].reverse()

/** The rating of the game on the board. */
export function PlayedRating({ rating, ratings }: { rating: number; ratings: BotRating[] }) {
  return (
    <div className={styles.rating}>
      <span>Stockfish</span>
      <div className={styles.clock} role="img" aria-label={spoken(rating, ratings)} data-beaten={isBeaten(rating, ratings)}>
        {shortText(rating)}
      </div>
    </div>
  )
}

/** The owner's results against a rating; the last is the present run of wins, out of those that beat it. */
export function Score({ rating, ratings, winsToBeat }: { rating: number; ratings: BotRating[]; winsToBeat: number }) {
  const id = useId()
  const record = ratings.find((entry) => entry.rating === rating)
  const streak = record?.streak ?? 0
  return (
    <section className={styles.score} aria-labelledby={id}>
      <h3 id={id}>Score</h3>
      <dl>
        <div><dt>Wins</dt><dd>{record?.wins ?? 0}</dd></div>
        <div><dt>Losses</dt><dd>{record?.losses ?? 0}</dd></div>
        <div><dt>Current streak</dt><dd>{streak > winsToBeat ? streak : `${streak}/${winsToBeat}`}</dd></div>
      </dl>
    </section>
  )
}

export function RatingSetting({ rating, ratings, disabled, onRating }: {
  rating: number
  ratings: BotRating[]
  disabled: boolean
  onRating: (rating: number) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const chosenRef = useRef<HTMLLIElement>(null)
  const shown = open && !disabled
  const step = (direction: 1 | -1) =>
    onRating(Math.min(FULL_STRENGTH, Math.max(LOWEST_RATING, rating + direction * RATING_STEP)))

  useEffect(() => {
    const chosen = chosenRef.current
    const list = chosen?.parentElement
    if (!shown || !chosen || !list) return
    // The chosen rating in the middle of the list, without moving the page.
    list.scrollTop = chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2
  }, [shown, rating])
  useEffect(() => {
    if (!shown) return
    const pressed = (event: PointerEvent) => {
      if (event.target instanceof Node && boxRef.current?.contains(event.target) !== true) setOpen(false)
    }
    document.addEventListener('pointerdown', pressed)
    return () => document.removeEventListener('pointerdown', pressed)
  }, [shown])

  const typed = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setOpen(false)
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    step(event.key === 'ArrowUp' ? 1 : -1)
  }
  return (
    <div className={styles.rating}>
      <span id={`${id}-label`}>Stockfish</span>
      <div ref={boxRef} className={styles.clock} data-beaten={isBeaten(rating, ratings)}>
        <button className={styles.ratingValue} type="button" role="combobox" aria-labelledby={`${id}-label`}
          aria-haspopup="listbox" aria-expanded={shown} aria-controls={shown ? id : undefined}
          aria-activedescendant={shown ? `${id}-${rating}` : undefined} disabled={disabled}
          onClick={() => setOpen(!open)} onKeyDown={typed} onBlur={() => setOpen(false)}>
          <span aria-hidden="true">{shortText(rating)}</span>
          <span className={styles.visuallyHidden}>{spoken(rating, ratings)}</span>
        </button>
        <PlaySteps up="Stronger" down="Weaker" canUp={!disabled && rating < FULL_STRENGTH}
          canDown={!disabled && rating > LOWEST_RATING} onStep={step} />
        {shown && (
          <ul id={id} className={styles.ratingList} role="listbox" aria-labelledby={`${id}-label`}
            // The rating keeps the focus, and with it the up and down keys.
            onMouseDown={(event) => event.preventDefault()}>
            {HIGHEST_FIRST.map((value) => (
              <li key={value} id={`${id}-${value}`} ref={value === rating ? chosenRef : undefined} role="option"
                aria-selected={value === rating} aria-label={spoken(value, ratings)} data-beaten={isBeaten(value, ratings)}
                onClick={() => {
                  onRating(value)
                  setOpen(false)
                }}>
                {shortText(value)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function isBeaten(rating: number, ratings: BotRating[]) {
  return ratings.some((entry) => entry.rating === rating && entry.beaten)
}

function shortText(rating: number) {
  return rating === FULL_STRENGTH ? 'Max' : String(rating)
}

/** The colour in words. */
function spoken(rating: number, ratings: BotRating[]) {
  return `${ratingText(rating)}, ${isBeaten(rating, ratings) ? 'beaten' : 'not beaten'}`
}
