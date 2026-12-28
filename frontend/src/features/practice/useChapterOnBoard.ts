// Stepping through one line of a study chapter on the Explorer's board, while the game waits behind it.
import { useEffect, useRef, useState } from 'react'
import { fetchChapter, studyFailure, type StudyChapter, type StudyMatch } from '../openings/openingExplorer'
import type { SessionFailure } from './thinkingPracticeParts'

export function useChapterOnBoard(onSessionFailure: SessionFailure, say: (message: string | null) => void) {
  const [chapter, setChapter] = useState<StudyChapter | null>(null)
  const [shown, setShown] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  /** Opens the chapter's main line for 0, otherwise that side line, after {@code ply} moves. */
  const open = async (match: StudyMatch, line: number, ply: number) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    say(null)
    try {
      const loaded = await fetchChapter(match.study.id, match.chapterIndex, line, controller.signal)
      if (controller.signal.aborted) return
      // Another line of the chapter on the board keeps the side it is seen from.
      if (chapter === null) setFlipped(false)
      setChapter(loaded)
      setShown(Math.min(ply, loaded.moves.length))
    } catch (error: unknown) {
      if (controller.signal.aborted) return
      const failure = studyFailure(error, onSessionFailure)
      if (failure !== null) say(failure.kind === 'study_not_found' ? 'This study is no longer saved.' : 'The chapter could not be opened.')
    }
  }
  /** Drops a chapter that is still on its way, so it cannot take the board later. */
  const cancel = () => request.current?.abort()
  const close = () => {
    cancel()
    setChapter(null)
  }
  return { chapter, shown, setShown, flipped, flip: () => setFlipped(!flipped), open, cancel, close }
}
