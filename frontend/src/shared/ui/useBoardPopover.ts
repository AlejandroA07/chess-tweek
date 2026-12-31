// The boxes that open above the board's buttons: Settings and Save.
import { useEffect, useEffectEvent, useRef } from 'react'

/**
 * Focuses the box as it opens and closes it on Escape, which goes back to its button, or on a
 * press outside {@code within}, the element that holds the box and the buttons.
 */
export function useBoardPopover(id: string, within: HTMLElement | null, onClose: () => void) {
  const boxRef = useRef<HTMLElement>(null)
  const close = useEffectEvent(onClose)
  useEffect(() => {
    boxRef.current?.focus({ preventScroll: true })
    const pressed = (event: PointerEvent) => {
      if (event.target instanceof Node && within?.contains(event.target) !== true) close()
    }
    const typed = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const button = [...within?.querySelectorAll<HTMLElement>('[aria-haspopup="dialog"]') ?? []]
        .find((candidate) => candidate.getAttribute('aria-controls') === id)
      close()
      button?.focus()
    }
    document.addEventListener('pointerdown', pressed)
    document.addEventListener('keydown', typed)
    return () => {
      document.removeEventListener('pointerdown', pressed)
      document.removeEventListener('keydown', typed)
    }
  }, [id, within])
  return boxRef
}
