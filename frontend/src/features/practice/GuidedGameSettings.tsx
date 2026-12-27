// The box that opens above the board's buttons: the reply settings, then saving the game.
import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { MAX_REPLY_RANK, type SavedGames } from './guidedGameApi'
import { ordinal } from './guidedGameText'
import { BOT_RATINGS, ratingText } from './botRatings'
import styles from './ThinkingPractice.module.css'

/** How the opponent's replies are chosen while autoreplay is on. */
export type ReplySettings = { mode: 'rank' | 'range'; rank: number; from: number; to: number }

const RANKS = Array.from({ length: MAX_REPLY_RANK }, (_, index) => index + 1)

/**
 * Autoreplay's settings, compact enough for the window: the reply at one rank or at random within
 * a range, and Stockfish's rating where no games are left (owner request, 2026-12-27). Escape or a
 * press outside {@code within} closes it.
 */
export function ReplySettingsBox({ id, reply, rating, rangeError, limits, lichessMissing, within, onReply, onRating, onClose, children }: {
  id: string
  reply: ReplySettings
  rating: string
  rangeError: string | null
  limits: SavedGames['ratings'] | null
  /** No Lichess connection: Stockfish plays every reply. */
  lichessMissing: boolean
  /** The element that holds this box and the button that opens it. */
  within: HTMLElement | null
  onReply: (reply: ReplySettings) => void
  onRating: (rating: string) => void
  onClose: () => void
  children: ReactNode
}) {
  const boxRef = useRef<HTMLElement>(null)
  const close = useEffectEvent(onClose)
  useEffect(() => {
    boxRef.current?.focus({ preventScroll: true })
    const pressed = (event: PointerEvent) => {
      if (event.target instanceof Node && within?.contains(event.target) !== true) close()
    }
    const typed = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      close()
      within?.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.focus()
    }
    document.addEventListener('pointerdown', pressed)
    document.addEventListener('keydown', typed)
    return () => {
      document.removeEventListener('pointerdown', pressed)
      document.removeEventListener('keydown', typed)
    }
  }, [within])
  const rankSelect = (label: string, value: number, onChange: (rank: number) => void, disabled: boolean) => (
    <select aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}>
      {RANKS.map((option) => <option key={option} value={option}>{ordinal(option)}</option>)}
    </select>
  )
  return (
    <section id={id} ref={boxRef} className={`${styles.compact} ${styles.settingsBox}`} role="dialog" aria-label="Reply settings" tabIndex={-1}>
      <fieldset>
        <legend>Autoreplay plays the most played move</legend>
        <div className={styles.settingsRow}>
          <label>
            <input type="radio" name="guided-game-reply" checked={reply.mode === 'rank'} onChange={() => onReply({ ...reply, mode: 'rank' })} />
            Always
          </label>
          {rankSelect('Rank', reply.rank, (rank) => onReply({ ...reply, rank }), reply.mode !== 'rank')}
        </div>
        <div className={styles.settingsRow}>
          <label>
            <input type="radio" name="guided-game-reply" checked={reply.mode === 'range'} onChange={() => onReply({ ...reply, mode: 'range' })} />
            Random
          </label>
          {rankSelect('From', reply.from, (from) => onReply({ ...reply, from }), reply.mode !== 'range')}
          <span aria-hidden="true">to</span>
          {rankSelect('To', reply.to, (to) => onReply({ ...reply, to }), reply.mode !== 'range')}
        </div>
      </fieldset>
      {rangeError !== null && <p className={styles.error} role="alert">{rangeError}</p>}
      <label className={styles.settingsRow}>
        <span>Stockfish</span>
        <select
          aria-label="Stockfish rating where no games are left"
          value={rating}
          disabled={limits === null}
          onChange={(event) => onRating(event.target.value)}
        >
          {BOT_RATINGS.map((value) => <option key={value} value={value}>{ratingText(value)}</option>)}
        </select>
      </label>
      <p className={styles.reason}>
        {lichessMissing ? 'Stockfish plays every reply until Lichess is connected.' : 'Stockfish replies where no games are left.'}
      </p>
      {children}
    </section>
  )
}
