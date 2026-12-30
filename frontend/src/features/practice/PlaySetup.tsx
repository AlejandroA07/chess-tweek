// Play against Stockfish before a game: what it is played with, and the Play button; and the column
// beside the board, before and during a game (docs/specs/bot-games.md, "The page").
import { useState } from 'react'
import { GameActions } from '../../shared/ui/GameActions'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { START_FEN } from '../openings/openingExplorer'
import { PlayArea } from './PlayArea'
import type { BotGame, BotHome, ChosenOpening, GameSettings } from './playApi'
import { PlayButtons } from './PlayButtons'
import { PlayOpenings } from './PlayOpenings'
import { PlayedRating, RatingSetting, Score } from './PlayRating'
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
  const { casual } = settings
  const decided = settings.openings.length > 0 ? 'The chosen opening decides your side' : undefined
  const chooseSide = decided !== undefined || starting ? null : (next: GameSettings['side']) => onChange({ ...settings, side: next })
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
              flipTitle={decided}
              onFlip={chooseSide && (() => chooseSide(side === 'white' ? 'black' : 'white'))}
              moves={{ on: movesOn && casual, disabled: starting || !casual, onTurn: onMovesOn }}
              within={controlsHost?.parentElement ?? null}
            />
          )}
          onMove={() => false}
        />
      )}
      left={<PlayOpenings home={home} openings={settings.openings} disabled={starting}
        onChange={(openings) => onChange({ ...settings, side: 'white', openings })} />}
      message={error !== null && <p className={styles.error} role="alert">{error}</p>}
      actions={<GameActions mode={casual ? 'casual' : 'rated'}
        onMode={(mode) => onChange({ ...settings, casual: mode === 'casual' })} side={side} onSide={chooseSide} sideNote={decided} busy={starting} question={null}
        onAbort={null} onDraw={null} onResign={null} />}
      controls={setControlsHost}
      right={(
        <div className={styles.standing}>
          <div className={styles.startBox}>
            <TimerSetting minutes={settings.minutes} max={choices.maxMinutes} on={settings.timed && !casual} disabled={starting || casual}
              onMinutes={(minutes) => onChange({ ...settings, minutes })} onTurn={(timed) => onChange({ ...settings, timed })} />
            <button className={styles.primaryButton} type="button" disabled={starting} onClick={onPlay}>Play</button>
          </div>
          <div className={styles.opponent}>
            <RatingSetting rating={settings.rating} ratings={ratings} disabled={starting}
              onRating={(rating) => onChange({ ...settings, rating })} />
            {!casual && <Score rating={settings.rating} ratings={ratings} />}
          </div>
        </div>
      )}
    />
  )
}

/** Beside the board during a game and after it; the score waits until a rated game is over. */
export function PlayStanding({ home, game, ownerMs, running }: {
  home: BotHome
  game: BotGame
  ownerMs: number
  running: boolean
}) {
  return (
    <div className={styles.standing}>
      {game.timed && <RunningTimer ownerMs={ownerMs} running={running} />}
      <div className={styles.opponent}>
        <PlayedRating rating={game.rating} ratings={home.ratings} />
        {game.phase === 'finished' && !game.casual && <Score rating={game.rating} ratings={home.ratings} />}
      </div>
      {game.casual && <p>Casual game</p>}
    </div>
  )
}

/** The owner's side against the chosen openings; White where only the draw between them decides it. */
function sideAgainst(openings: ChosenOpening[], { repertoires }: BotHome): GameSettings['side'] {
  return openings.every(({ repertoireId, botSide }) =>
    (repertoires.find((repertoire) => repertoire.id === repertoireId)?.botSide ?? botSide) === 'white') ? 'black' : 'white'
}
