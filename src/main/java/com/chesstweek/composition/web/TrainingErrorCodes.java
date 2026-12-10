package com.chesstweek.composition.web;

/**
 * The error codes the Puzzle, Own Puzzle, and guided-course endpoints return in {@code {"error": ...}}. The
 * interface reads them from {@code frontend/src/trainingErrorCodes.ts};
 * {@code TrainingErrorCodesTest} keeps both lists aligned.
 */
final class TrainingErrorCodes {

    static final String NOT_CONNECTED = "not_connected";
    static final String SESSION_UNAVAILABLE = "session_unavailable";
    static final String TRAINING_UNAVAILABLE = "training_unavailable";
    static final String INVALID_REQUEST = "invalid_training_request";
    static final String ILLEGAL_MOVE = "illegal_training_move";
    static final String ATTEMPT_NOT_FOUND = "attempt_not_found";
    static final String ATTEMPT_FINISHED = "attempt_finished";
    static final String NO_PUZZLE_AVAILABLE = "no_puzzle_available";
    static final String SESSION_COMPLETE = "session_complete";
    static final String SESSION_NOT_FOUND = "session_not_found";
    static final String LESSON_NOT_FOUND = "lesson_not_found";
    static final String LESSON_INCOMPLETE = "lesson_incomplete";
    static final String EXERCISE_NOT_FOUND = "exercise_not_found";
    static final String EXERCISE_NOT_RESOLVED = "exercise_not_resolved";
    static final String OWN_PUZZLE_NOT_FOUND = "own_puzzle_not_found";
    static final String OWN_PUZZLE_CLASSIFIED = "own_puzzle_classified";
    static final String OWN_PUZZLE_NOT_DISCARDED = "own_puzzle_not_discarded";
    static final String NO_NEW_OWN_PUZZLES = "no_new_own_puzzles";
    static final String PATTERN_NOT_FOUND = "pattern_not_found";
    static final String LADDER_COMPLETE = "ladder_complete";
    static final String PLAYTHROUGH_NOT_FOUND = "playthrough_not_found";
    static final String TOO_MANY_PLAYTHROUGHS = "too_many_playthroughs";
    static final String PRACTICE_POSITION_NOT_FOUND = "practice_position_not_found";
    static final String PRACTICE_WRONG_STAGE = "practice_wrong_stage";
    static final String PRACTICE_REFERENCE_WITHHELD = "practice_reference_withheld";
    static final String PRACTICE_NOT_COMMITTED = "practice_not_committed";
    static final String LOOP_NO_POSITION = "loop_no_position";
    static final String GUIDED_GAME_NOT_FOUND = "guided_game_not_found";
    static final String GUIDED_GAME_STALE = "guided_game_stale";
    static final String TOO_MANY_GUIDED_GAMES = "too_many_guided_games";
    static final String GAME_NOT_FOUND = "game_not_found";
    static final String TOO_MANY_FAVORITES = "too_many_favorite_games";
    static final String ENGINE_PROFILE_MISSING = "engine_profile_missing";
    static final String ENGINE_PROFILE_OUTDATED = "engine_profile_outdated";
    static final String ENGINE_BUSY = "engine_busy";
    static final String ENGINE_UNAVAILABLE = "engine_unavailable";
    static final String ENGINE_FAILED = "engine_failed";
    static final String LICHESS_RATE_LIMITED = "lichess_rate_limited";
    static final String LICHESS_UNAVAILABLE = "lichess_unavailable";
    static final String REPERTOIRE_NOT_FOUND = "repertoire_not_found";
    static final String REPERTOIRE_NAME_TAKEN = "repertoire_name_taken";
    static final String TOO_MANY_REPERTOIRES = "too_many_repertoires";
    static final String REPERTOIRE_SESSION_NOT_FOUND = "repertoire_session_not_found";
    static final String REPERTOIRE_SESSION_FINISHED = "repertoire_session_finished";
    static final String REPERTOIRE_SESSION_STALE = "repertoire_session_stale";
    static final String NO_BETTER_MOVE = "no_better_move";
    static final String GUIDE_LINE_NOT_FOUND = "guide_line_not_found";
    static final String GUIDE_LINE_NOT_ENDED = "guide_line_not_ended";
    static final String TOO_MANY_GUIDE_LINES = "too_many_guide_lines";

    private TrainingErrorCodes() {}
}
