// The page's own buttons beside a board's step buttons: pictures that name themselves.
import type { ComponentProps } from 'react'
import styles from './BoardButton.module.css'

const ICONS = {
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  restart: 'M4 4v5h5M4.6 9A8 8 0 1 1 4 13.5',
  flip: 'M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4',
  save: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  settings: 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
}

export function BoardIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

/** `title` is what the pointer shows, the label unless the page says more. */
export function BoardButton({ icon, label, title = label, ...button }: {
  icon: keyof typeof ICONS
  label: string
} & Omit<ComponentProps<'button'>, 'type' | 'className' | 'children' | 'aria-label'>) {
  return (
    <button className={styles.button} type="button" title={title} aria-label={label} {...button}>
      <BoardIcon name={icon} />
    </button>
  )
}
