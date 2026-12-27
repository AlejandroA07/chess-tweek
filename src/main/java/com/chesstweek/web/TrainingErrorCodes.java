package com.chesstweek.web;

/**
 * The error codes the Puzzle, Own Puzzle, and guided-course endpoints return in {@code {"error": ...}}. The
 * interface reads them from {@code frontend/src/shared/api/trainingErrorCodes.ts};
 * {@code TrainingErrorCodesTest} keeps both lists aligned.
 */
public final class TrainingErrorCodes {

    public static final String INSTALL_KEY_REQUIRED = "install_key_required";
    public static final String NOT_CONNECTED = "not_connected";
    public static final String SESSION_UNAVAILABLE = "session_unavailable";
    public static final String TRAINING_UNAVAILABLE = "training_unavailable";
    public static final String INVALID_REQUEST = "invalid_training_request";
    public static final String ILLEGAL_MOVE = "illegal_training_move";
    public static final String ATTEMPT_NOT_FOUND = "attempt_not_found";
    public static final String ATTEMPT_FINISHED = "attempt_finished";
    public static final String NO_PUZZLE_AVAILABLE = "no_puzzle_available";
    public static final String SESSION_COMPLETE = "session_complete";
    public static final String SESSION_NOT_FOUND = "session_not_found";
    public static final String OWN_PUZZLE_NOT_FOUND = "own_puzzle_not_found";
    public static final String OWN_PUZZLE_CLASSIFIED = "own_puzzle_classified";
    public static final String OWN_PUZZLE_NOT_DISCARDED = "own_puzzle_not_discarded";
    public static final String NO_NEW_OWN_PUZZLES = "no_new_own_puzzles";
    public static final String PATTERN_NOT_FOUND = "pattern_not_found";
    public static final String LADDER_COMPLETE = "ladder_complete";
    public static final String WOODPECKER_LIBRARY_NOT_READY = "woodpecker_library_not_ready";
    public static final String PLAYTHROUGH_NOT_FOUND = "playthrough_not_found";
    public static final String TOO_MANY_PLAYTHROUGHS = "too_many_playthroughs";
    public static final String GUIDED_GAME_NOT_FOUND = "guided_game_not_found";
    public static final String GUIDED_GAME_STALE = "guided_game_stale";
    public static final String TOO_MANY_GUIDED_GAMES = "too_many_guided_games";
    public static final String BOT_GAME_NOT_FOUND = "bot_game_not_found";
    public static final String BOT_GAME_STALE = "bot_game_stale";
    public static final String BOT_GAME_IN_PROGRESS = "bot_game_in_progress";
    public static final String IMPORT_NOT_FOUND = "import_not_found";
    public static final String IMPORT_EMPTY = "import_empty";
    public static final String IMPORT_TOO_LARGE = "import_too_large";
    public static final String TOO_MANY_IMPORTS = "too_many_imports";
    public static final String GAME_NOT_FOUND = "game_not_found";
    public static final String ANALYSIS_BUSY = "analysis_busy";
    public static final String TOO_MANY_FAVORITES = "too_many_favorite_games";
    public static final String ENGINE_PROFILE_MISSING = "engine_profile_missing";
    public static final String ENGINE_PROFILE_OUTDATED = "engine_profile_outdated";
    public static final String ENGINE_BUSY = "engine_busy";
    public static final String ENGINE_UNAVAILABLE = "engine_unavailable";
    public static final String ENGINE_FAILED = "engine_failed";
    public static final String LICHESS_RATE_LIMITED = "lichess_rate_limited";
    public static final String LICHESS_UNAVAILABLE = "lichess_unavailable";
    public static final String REPERTOIRE_NOT_FOUND = "repertoire_not_found";
    public static final String REPERTOIRE_NAME_TAKEN = "repertoire_name_taken";
    public static final String TOO_MANY_REPERTOIRES = "too_many_repertoires";
    public static final String TOO_MANY_REPERTOIRE_MOVES = "too_many_repertoire_moves";
    public static final String REPERTOIRE_MOVE_CONFLICT = "repertoire_move_conflict";
    public static final String REPERTOIRE_SESSION_NOT_FOUND = "repertoire_session_not_found";
    public static final String REPERTOIRE_SESSION_FINISHED = "repertoire_session_finished";
    public static final String REPERTOIRE_SESSION_STALE = "repertoire_session_stale";
    public static final String NO_BETTER_MOVE = "no_better_move";
    public static final String PROFILE_EXISTS = "profile_exists";
    public static final String PROFILE_NOT_FOUND = "profile_not_found";

    private TrainingErrorCodes() {}
}
