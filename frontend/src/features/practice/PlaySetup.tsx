// Play against Stockfish before a game: what it is played with, and the Play button; and the column
// beside the board, before and during a game (docs/specs/bot-games.md, "The page").
import { useId, useState, type ReactNode } from 'react'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { START_FEN } from '../openings/openingExplorer'
import { BOT_RATINGS, FULL_STRENGTH, ratingText, stockfishName } from './botRatings'
import { PlayArea } from './PlayArea'
import type { BotGame, BotHome, ChosenOpening, GameSettings } from './playApi'
import { PlayButtons } from './PlayButtons'
import { PlayOpenings } from './PlayOpenings'
import { highestBeaten, streakText } from './playText'
import { RunningTimer, TimerSetting } from './PlayTimer'
import styles from './ThinkingPractice.module.css'

/** The starting position, to look at only, between the choices. */
export function PlaySetup({ home, settings, starting, error, movesOn, onMovesOn, onChange, onPlay }: {
  home: BotHome
  settings: GameSettings
  /** Play was pressed, and the game is on its way. */
  starting: boolean
  error: string | null
  movesOn: boolean
  onMovesOn: (on: boolean) => void
  onChange: (settings: GameSettings) => void
  onPlay: () => void
}) {
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const { choices, ratings } = home
  const streakId = useId()
  const side = settings.openings.length === 0 ? settings.side : sideAgainst(settings.openings, home)
  return (
    <PlayArea
      label="New game"
      board={(
        <InteractiveChessBoard
          fen={START_FEN}
          orientation={side}
          label={`The starting position, seen as ${side === 'white' ? 'White' : 'Black'}`}
          disabled
          solution={null}
          navigation={{ atStart: true, atEnd: true, onStep: () => {} }}
          controlsHost={controlsHost}
          actions={(
            <PlayButtons
              onRestart={null}
              flipTitle={settings.openings.length === 0 ? 'Flip board' : 'The chosen opening decides your side'}
              onFlip={settings.openings.length > 0 || starting ? null
                : () => onChange({ ...settings, side: side === 'white' ? 'black' : 'white' })}
              moves={{ on: movesOn, disabled: starting, onTurn: onMovesOn }}
              within={controlsHost?.parentElement ?? null}
            />
          )}
          onMove={() => false}
        />
      )}
      left={<PlayOpenings home={home} openings={settings.openings} disabled={starting}
        onChange={(openings) => onChange({ ...settings, side: 'white', openings })} />}
      message={error !== null && <p className={styles.error} role="alert">{error}</p>}
      controls={setControlsHost}
      right={(
        <Standing home={home} rating={(
          <>
            <label className={styles.field}>
              <span>Stockfish&rsquo;s rating</span>
              <select value={settings.rating} aria-describedby={streakId} disabled={starting}
                onChange={(event) => onChange({ ...settings, rating: Number(event.target.value) })}>
                {BOT_RATINGS.map((value) => (
                  <option key={value} value={value}>
                    {ratingText(value)}{ratings.some((entry) => entry.rating === value && entry.beaten) ? ' · beaten' : ''}
                  </option>
                ))}
              </select>
            </label>
            <Streak id={streakId} home={home} rating={settings.rating} />
          </>
        )}>
          <TimerSetting minutes={settings.minutes} max={choices.maxMinutes} on={settings.timed} disabled={starting}
            onMinutes={(minutes) => onChange({ ...settings, minutes })} onTurn={(timed) => onChange({ ...settings, timed })} />
          <button className={styles.primaryButton} type="button" disabled={starting} onClick={onPlay}>Play</button>
        </Standing>
      )}
    />
  )
}

/** Beside the board during a game and after it. */
export function PlayStanding({ home, game, ownerMs, running }: {
  home: BotHome
  game: BotGame
  ownerMs: number
  running: boolean
}) {
  return (
    <Standing home={home} rating={(
      <>
        <p className={styles.opponent}>{stockfishName(game.rating)}</p>
        <Streak home={home} rating={game.rating} />
        {game.commonMoves && <p>This game does not count: it shows the most common moves.</p>}
      </>
    )}>
      {game.timed && <RunningTimer ownerMs={ownerMs} running={running} />}
    </Standing>
  )
}

/** The rating at the top, the timer in the middle, and the highest rating beaten at the foot. */
function Standing({ home, rating, children }: { home: BotHome; rating: ReactNode; children: ReactNode }) {
  const best = highestBeaten(home.ratings)
  return (
    <>
      <div className={styles.standingTop}>{rating}</div>
      <div className={styles.standingMiddle}>{children}</div>
      <p className={styles.standingBest}>Highest rating beaten <strong>{best === FULL_STRENGTH ? ratingText(best) : best ?? 0}</strong></p>
    </>
  )
}

function Streak({ id, home, rating }: { id?: string; home: BotHome; rating: number }) {
  return <p id={id}>{streakText(home.ratings.find((entry) => entry.rating === rating), home.choices.winsToBeat)}.</p>
}

/** The owner's side against the chosen openings; White where only the draw between them decides it. */
function sideAgainst(openings: ChosenOpening[], { repertoires }: BotHome): GameSettings['side'] {
  return openings.every(({ repertoireId, botSide }) =>
    (repertoires.find((repertoire) => repertoire.id === repertoireId)?.botSide ?? botSide) === 'white') ? 'black' : 'white'
}
