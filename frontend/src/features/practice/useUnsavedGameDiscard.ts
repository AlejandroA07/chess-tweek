// Discards an unsaved Guided Game when its page is left. Moved from GuidedGame.tsx.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { deleteGame, type GuidedGame as Game } from './guidedGameApi'

/**
 * Unsaved games waiting to be discarded after their page was left. A development double render
 * leaves and returns at once, so the discard waits a moment and is cancelled by the return.
 */
const pendingDiscards = new Map<number, ReturnType<typeof setTimeout>>()

/**
 * An unsaved game is discarded when its page is left (owner decision, 2026-12-03). Before an
 * unfinished one is lost to a reload or a closed tab, the browser asks for confirmation.
 */
export function useUnsavedGameDiscard(game: Game | null) {
  const shown = useRef(game)
  useLayoutEffect(() => {
    shown.current = game
  })
  const currentId = game?.id ?? null
  useEffect(() => {
    if (currentId === null) return
    const scheduled = pendingDiscards.get(currentId)
    if (scheduled !== undefined) clearTimeout(scheduled)
    pendingDiscards.delete(currentId)
    // By the time a discard runs, another game can be on the board. Its state says nothing about
    // this one, and a game replaced on the page was already discarded there if it was unsaved.
    const isUnsaved = () => shown.current?.id === currentId && !shown.current.saved
    const discard = () => {
      if (isUnsaved()) void deleteGame(currentId, true).catch(() => undefined)
    }
    const warn = (event: BeforeUnloadEvent) => {
      if (isUnsaved() && shown.current?.phase !== 'finished') event.preventDefault()
    }
    window.addEventListener('pagehide', discard)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('pagehide', discard)
      window.removeEventListener('beforeunload', warn)
      pendingDiscards.set(currentId, setTimeout(() => {
        pendingDiscards.delete(currentId)
        discard()
      }, 100))
    }
  }, [currentId])
}
