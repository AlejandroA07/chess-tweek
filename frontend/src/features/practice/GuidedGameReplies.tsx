// Guided Game's box for the opponent's replies. Moved from GuidedGame.tsx.
import { useId } from 'react'
import { MAX_REPLY_RANK, type GuidedGame as Game, type SavedGames } from './guidedGameApi'
import { COMMON_REPLY_RANGE, ordinal, plyNumber } from './guidedGameText'
import { positionBefore, type Turn } from './guidedGamePosition'
import { BOT_RATINGS, ratingText, stockfishName } from './botRatings'
import { CommonMoves } from './GuidedGameCommonMoves'
import styles from './ThinkingPractice.module.css'

/** How the opponent's replies are chosen when the owner does not choose them (Auto). */
export type ReplySettings = { mode: 'rank' | 'range'; rank: number; from: number; to: number }

const RANKS = Array.from({ length: MAX_REPLY_RANK }, (_, index) => index + 1)

/**
 * The opponent's replies: Auto plays the most played reply at the chosen rank, or at random within
 * a range, with Stockfish where none was played; Manual lets the owner choose from the Lichess list.
 * In Auto the settings and the list are hidden until asked for (owner request, 2026-12-09); in
 * Manual the list shows on the opponent's turn, to choose from. The list is the opponent's on their
 * turn, and afterwards the one the last reply came from: never the owner's own options.
 */
export function RepliesPanel({
  game,
  fen,
  turn,
  manual,
  lichessMissing,
  reply,
  rating,
  rangeError,
  limits,
  showSettings,
  showList,
  onShowSettings,
  onShowList,
  asking,
  error,
  canChoose,
  onManual,
  onReply,
  onRating,
  onChoose,
  onAskAgain,
}: {
  game: Game | null
  fen: string
  turn: Turn
  manual: boolean
  /** No Lichess connection: Auto's replies are Stockfish's, and there is no list. */
  lichessMissing: boolean
  reply: ReplySettings
  rating: string
  rangeError: string | null
  limits: SavedGames['ratings'] | null
  showSettings: boolean
  showList: boolean
  onShowSettings: (show: boolean) => void
  onShowList: (show: boolean) => void
  asking: boolean
  error: string | null
  canChoose: boolean
  onManual: (manual: boolean) => void
  onReply: (reply: ReplySettings) => void
  onRating: (rating: string) => void
  onChoose: (move: string) => void
  onAskAgain: () => void
}) {
  const rankSelect = (label: string, value: number, onChange: (rank: number) => void, disabled: boolean) => (
    <label className={styles.field}>
      <span>{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}>
        {RANKS.map((option) => (
          <option key={option} value={option}>{option === 1 ? '1st (most played)' : ordinal(option)}</option>
        ))}
      </select>
    </label>
  )
  const lastReply = game === null ? undefined
    : [...game.moves].reverse().find((move) => !move.byOwner && move.ply >= game.openingPlies)
  const lastReplyBefore = game !== null && lastReply !== undefined ? positionBefore(game, lastReply.ply) : null
  // A setting that needs fixing is never hidden.
  const settingsOpen = !manual && (showSettings || rangeError !== null)
  // In Manual the owner chooses from the list, so it is always there on the opponent's turn.
  const choosing = manual && turn === 'opponent'
  const listOpen = choosing || showList
  const settingsId = useId()
  const listId = useId()
  const auto = reply.mode === 'rank'
    ? reply.rank === 1 ? 'the most played reply' : `the ${ordinal(reply.rank)} most played reply`
    : `a reply ranked ${ordinal(reply.from)} to ${ordinal(reply.to)} most played, at random`
  return (
    <section className={`${styles.panel} ${styles.compact}`} aria-labelledby="replies-title">
      <div className={styles.repliesHeader}>
        <h3 id="replies-title">Your opponent&rsquo;s replies</h3>
        <button
          className={manual ? styles.primaryButton : styles.secondaryButton}
          type="button"
          aria-pressed={manual}
          onClick={() => onManual(!manual)}
        >
          Manual
        </button>
      </div>
      <p className={styles.reason}>
        {manual
          ? lichessMissing
            ? 'You play each reply on the board.'
            : 'You choose each reply from the most played moves, or play it on the board.'
          : lichessMissing
            ? `Auto: ${rating !== '' ? stockfishName(Number(rating)) : 'Stockfish'} replies. The most played replies need Lichess.`
            : `Auto: ${auto} at ${COMMON_REPLY_RANGE}${rating !== '' ? `; ${stockfishName(Number(rating))} where none were played` : ''}.`}
      </p>
      <div className={styles.actions}>
        {!manual && (
          <button
            className={styles.textButton}
            type="button"
            aria-expanded={settingsOpen}
            aria-controls={settingsOpen ? settingsId : undefined}
            onClick={() => onShowSettings(!showSettings)}
          >
            Reply settings
          </button>
        )}
        {!choosing && (
          <button
            className={styles.textButton}
            type="button"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            onClick={() => onShowList(!showList)}
          >
            Most played moves
          </button>
        )}
      </div>
      {settingsOpen && (
        <fieldset id={settingsId} className={styles.rangeFields}>
          <legend>Which reply</legend>
          <div className={styles.replyOption}>
            <label className={styles.check}>
              <input type="radio" name="guided-game-reply" checked={reply.mode === 'rank'} onChange={() => onReply({ ...reply, mode: 'rank' })} />
              Always the same rank
            </label>
            {rankSelect('Rank', reply.rank, (rank) => onReply({ ...reply, rank }), reply.mode !== 'rank')}
          </div>
          <div className={styles.replyOption}>
            <label className={styles.check}>
              <input type="radio" name="guided-game-reply" checked={reply.mode === 'range'} onChange={() => onReply({ ...reply, mode: 'range' })} />
              At random between
            </label>
            {rankSelect('From', reply.from, (from) => onReply({ ...reply, from }), reply.mode !== 'range')}
            {rankSelect('To', reply.to, (to) => onReply({ ...reply, to }), reply.mode !== 'range')}
          </div>
          {rangeError !== null && <p className={styles.error} role="alert">{rangeError}</p>}
          <label className={styles.field}>
            <span>Stockfish rating where no games are left</span>
            <select value={rating} disabled={limits === null} onChange={(event) => onRating(event.target.value)}>
              {BOT_RATINGS.map((value) => <option key={value} value={value}>{ratingText(value)}</option>)}
            </select>
          </label>
          <small>
            Rank 1 is the move played most often. Where fewer replies were played, the least played of them is used.
            {' '}Ratings below 1350 are estimated.
          </small>
        </fieldset>
      )}
      {asking && <p role="status">Looking up the most played replies at {COMMON_REPLY_RANGE}…</p>}
      {error !== null && (
        <>
          <p className={styles.error} role="alert">{error}</p>
          <button className={styles.primaryButton} type="button" onClick={onAskAgain}>Ask again</button>
        </>
      )}
      {listOpen && (
        <div id={listId}>
          {turn === 'opponent' ? (
            <CommonMoves
              key={fen}
              fen={fen}
              played={null}
              title="Most played here"
              onChoose={manual && canChoose ? onChoose : null}
            />
          ) : game !== null && lastReply !== undefined && lastReplyBefore !== null ? (
            <CommonMoves
              key={lastReplyBefore}
              fen={lastReplyBefore}
              played={lastReply.move}
              title={`Before your opponent’s ${plyNumber(lastReply.ply, game.startFen)}${lastReply.san}`}
              onChoose={null}
            />
          ) : (
            <p className={styles.reason}>The most played replies show on your opponent&rsquo;s turn.</p>
          )}
        </div>
      )}
    </section>
  )
}
