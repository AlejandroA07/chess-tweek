/**
 * Error codes the Puzzle, Own Puzzle, and guided-course endpoints return in `{"error": ...}`.
 * They mirror `TrainingErrorCodes.java`; `TrainingErrorCodesTest` fails if this list names a code
 * the server does not define.
 */
export const SERVER_ERROR = {
  sessionUnavailable: 'session_unavailable',
  trainingUnavailable: 'training_unavailable',
  illegalMove: 'illegal_training_move',
  attemptNotFound: 'attempt_not_found',
  attemptFinished: 'attempt_finished',
  noPuzzleAvailable: 'no_puzzle_available',
  sessionComplete: 'session_complete',
  sessionNotFound: 'session_not_found',
  ownPuzzleNotFound: 'own_puzzle_not_found',
  ownPuzzleClassified: 'own_puzzle_classified',
  ownPuzzleNotDiscarded: 'own_puzzle_not_discarded',
  noNewOwnPuzzles: 'no_new_own_puzzles',
  patternNotFound: 'pattern_not_found',
  ladderComplete: 'ladder_complete',
  practiceReferenceWithheld: 'practice_reference_withheld',
  loopNoPosition: 'loop_no_position',
  guidedGameNotFound: 'guided_game_not_found',
  guidedGameStale: 'guided_game_stale',
  tooManyGuidedGames: 'too_many_guided_games',
  gameNotFound: 'game_not_found',
  engineProfileMissing: 'engine_profile_missing',
  engineProfileOutdated: 'engine_profile_outdated',
  engineBusy: 'engine_busy',
  engineUnavailable: 'engine_unavailable',
  engineFailed: 'engine_failed',
  repertoireNotFound: 'repertoire_not_found',
  repertoireNameTaken: 'repertoire_name_taken',
  tooManyRepertoires: 'too_many_repertoires',
  repertoireSessionNotFound: 'repertoire_session_not_found',
  repertoireSessionFinished: 'repertoire_session_finished',
  repertoireSessionStale: 'repertoire_session_stale',
  noBetterMove: 'no_better_move',
} as const
