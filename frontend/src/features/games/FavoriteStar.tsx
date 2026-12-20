import styles from './FavoriteStar.module.css'

/** A star that marks a game as a favorite; pressed while it is one. */
export function FavoriteStar({
  favorite,
  opponent,
  busy = false,
  onToggle,
}: {
  favorite: boolean
  /** The opponent's name, so the button says which game it stars. */
  opponent: string
  busy?: boolean
  onToggle: () => void
}) {
  return (
    <button
      className={styles.star}
      type="button"
      aria-pressed={favorite}
      aria-label={`Favorite: game against ${opponent}`}
      title={favorite ? 'Remove from favorites' : 'Add to favorites'}
      disabled={busy}
      onClick={onToggle}
    >
      <span aria-hidden="true">{favorite ? '★' : '☆'}</span>
    </button>
  )
}
