import { gameReviewHref } from '../games/gameRef'
import { nextOwnSessionPuzzle, requestOwnHint, revealOwnPuzzle, startOwnListSession, submitOwnMove, type OwnCompletion } from './ownPuzzleApi'
import { lowerFirst, moveText, ownAttempt } from './OwnPuzzles'
import { PuzzlePlayer, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import { ReasoningQuestions } from './ReasoningQuestions'
import shared from './PuzzleTraining.module.css'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'

/**
 * Guided Reasoning: the owner's hardest Own Puzzles, the ones in Hard to Solve after several wrong
 * moves or a hint, with every question to ask before a move beside the board. It is the same
 * Practice Session as Own Repetition's Hard to Solve, so results move puzzles between Training
 * Lists by the same rules. After the solution the board stays open to play the position on.
 */
export function GuidedReasoning({
  backHref,
  onSessionFailure,
}: {
  backHref: string
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const source: PlayerSource<OwnCompletion> = {
    key: 'guided-reasoning',
    back: { href: backHref, label: 'Back to Training dashboard' },
    eyebrow: 'Guided Reasoning',
    title: 'Guided Reasoning',
    description: '',
    noHeader: true,
    practice: false,
    nextLabel: 'Next puzzle',
    start: {
      kind: 'session',
      create: async () => (await startOwnListSession('hard_to_solve')).sessionId,
      next: async (sessionId) => {
        const next = await nextOwnSessionPuzzle(sessionId)
        return { ...next, attempt: ownAttempt(next.attempt) }
      },
    },
    emptyText:
      'No Own Puzzles are in Hard to Solve right now. An Own Puzzle comes here after two or more wrong ' +
      'moves or a hint, in New Own Puzzles or Own Repetition.',
    replacedText:
      'This session ended because another Own Puzzles Practice Session was started. Start a new session to continue.',
    progressLabel: 'Hard to Solve',
    wrongText: 'Not the solution. The position is unchanged; go back through the questions before your next try.',
    solvedText: 'Solved. Keep playing if you like: move either side to continue the position.',
    move: submitOwnMove,
    hint: requestOwnHint,
    reveal: revealOwnPuzzle,
    completionExtra: (completion) => (
      <>
        <p className={shared.muted}>
          The board stays open: move either side to play the position on. These moves are not checked or saved.
        </p>
        <Link className={shared.externalLink} to={routePath(gameReviewHref(completion.sourceGame, completion.sourceGame.ply))}>
          Open the source game at {lowerFirst(moveText(completion.sourceGame.ply))}
        </Link>
      </>
    ),
    aside: <ReasoningQuestions />,
  }
  return <PuzzlePlayer source={source} onSessionFailure={onSessionFailure} />
}
