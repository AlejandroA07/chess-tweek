
export interface Account {
    id: string;
    ratings: Ratings;
    ratingsCheckedAt: string;
    username: string;
}

export interface AccountResponse {
    id: string;
    perfs: Perfs;
    username: string;
}

export interface Analysis {
    eligible: boolean;
    myMoves: Version | null;
    opponentMoves: Version | null;
    puzzlesSolved: boolean;
    status: string;
}

export interface Answer {
    notSure: boolean;
    text: string;
}

export interface AnswerResponse {
    notSure: boolean;
    text: string;
}

export interface ApiError {
    error: string;
}

export interface BackupResponse {
    beforeRestore: boolean;
    bytes: number;
    createdAt: DateAsString;
    name: string;
}

export interface BackupsResponse {
    backups: BackupResponse[];
    kept: number;
    lastRestore: LastRestoreResponse | null;
    pendingRestore: string | null;
}

export interface BotGameChoicesResponse {
    fullStrength: number;
    lowestMeasuredRating: number;
    lowestRating: number;
    maxOpenings: number;
    minutes: number[];
    ratingStep: number;
    standardMinutes: number;
    standardRating: number;
    winsToBeat: number;
}

export interface BotGameHomeResponse {
    choices: BotGameChoicesResponse;
    game: BotGameResponse | null;
    ratings: BotRatingResponse[];
    repertoires: BotRepertoireResponse[];
}

export interface BotGameOpeningResponse {
    name: string | null;
    repertoireId: number | null;
}

export interface BotGameResponse {
    botMs: number;
    clockRunning: boolean;
    ending: BotGameEnding | null;
    fen: string;
    id: number;
    lastMove: string | null;
    minutes: number;
    openings: BotGameOpeningResponse[];
    ownerMs: number;
    ownerSide: PlayerColor;
    phase: BotGamePhase;
    ply: number;
    rating: number;
    result: GameOutcome | null;
    storedGameId: string | null;
}

export interface BotGroupResponse {
    aiLevel: number | null;
    draws: number;
    games: number;
    losses: number;
    ratingFrom: number | null;
    ratingTo: number | null;
    type: BotGroupType;
    wins: number;
}

export interface BotNamedOpeningResponse {
    botSide: PlayerColor;
    name: string;
}

export interface BotOpeningSearchResponse {
    openings: BotNamedOpeningResponse[];
}

export interface BotRatingResponse {
    beaten: boolean;
    draws: number;
    losses: number;
    rating: number;
    streak: number;
    wins: number;
}

export interface BotRecordResponse {
    draws: number;
    games: number;
    groups: BotGroupResponse[];
    highestRating: number | null;
    losses: number;
    lowestRating: number | null;
    wins: number;
}

export interface BotRepertoireResponse {
    botSide: PlayerColor;
    id: number;
    name: string;
}

export interface CardVariationBody {
    key: string;
    name: string;
}

export interface CatalogResponse {
    games: GameCard[];
    limit: number;
    offset: number;
    total: number;
}

export interface CategoriesResponse {
    categories: CategoryResponse[];
}

export interface CategoryResponse {
    group: string;
    key: string;
    kind: CategoryKind;
    name: string;
    parentKey: string | null;
    puzzles: number;
}

export interface ChapterBody {
    branchPly: number;
    chapterIndex: number;
    intro: string | null;
    line: number;
    moves: ChapterMoveBody[];
    name: string;
    start: string;
    study: StudyBody;
    url: string;
}

export interface ChapterMoveBody {
    comment: string | null;
    fen: string;
    san: string;
    uci: string;
}

export interface CheckResponse {
    checkedAt: string;
    remoteBytes: number;
    remoteSnapshotDate: string;
    updateAvailable: boolean;
}

export interface ChessComPlayerResponse {
    username: string | null;
}

export interface ChessComRetrievalResponse {
    before: string | null;
    created: number;
    mode: RetrievalMode | null;
    moreAvailable: boolean;
    received: number;
    rejected: number;
    requested: number;
    unchanged: number;
    updated: number;
}

export interface CommandsResponse {
    commands: string[];
    replaced: boolean;
    task: string | null;
}

export interface CompactionResponse {
    bytesAfter: number | null;
    bytesBefore: number;
    finishedAt: string | null;
    phase: CompactionPhase;
}

export interface CorpusResponse {
    compaction: CompactionResponse | null;
    fileKept: boolean;
    filter: FilterResponse | null;
    issues: IssueResponse[];
    lastCheck: CheckResponse | null;
    latestImport: ImportResponse | null;
    level: LevelResponse;
    storage: StorageResponse;
    stored: StoredResponse | null;
}

export interface CoverageBody {
    checkedPositions: number;
    coveredPercent: number;
    gaps: GapBody[];
    retryAfterSeconds: number | null;
    startGames: number;
    stop: CoverageStop;
    target: number;
}

export interface DeletedGameResponse {
    deletedAt: string;
    id: string;
    opponentName: string;
    ownerColor: PlayerColor;
    playedAt: string;
    result: GameOutcome;
    source: GameSite;
}

export interface DeletedGamesResponse {
    games: DeletedGameResponse[];
    total: number;
}

export interface DetailBody {
    moves: RepertoireMoveBody[];
    repertoire: RepertoireSummaryBody;
    startFen: string;
    startUci: string[];
}

export interface DrillBody {
    answered: number;
    color: RepertoireColor;
    feedback: FeedbackBody | null;
    fen: string;
    limit: number;
    line: string[];
    newLine: boolean;
    note: string | null;
    problem: TrainerProblem | null;
    repertoireId: number;
    repertoireName: string;
    retryAfterSeconds: number | null;
    sessionId: number;
    stage: TrainerStage;
    startFen: string;
}

export interface EngineLineResponse {
    centipawns: number | null;
    mate: number | null;
    moves: StudyMoveResponse[];
}

export interface EngineProfileResponse {
    benchmarkNodesPerPosition: number;
    benchmarkPositions: number;
    createdAt: string;
    deepNodes: number;
    deepTargetMs: number;
    engineName: string;
    hashMb: number;
    id: number;
    multiPv: number;
    nodesPerSecond: number;
    quickNodes: number;
    quickTargetMs: number;
    threads: number;
}

export interface EngineResponse {
    browserStandsIn: boolean;
    engineName: string | null;
    path: string | null;
    profile: EngineProfileResponse | null;
    state: EngineState;
}

export interface EvaluationResponse {
    centipawns: number | null;
    mate: number | null;
    whiteExpected: number;
}

export interface FamiliesResponse {
    families: FamilySummaryResponse[];
    motif: string;
}

export interface FamilyGroupsResponse {
    exact: FamilySummaryResponse[];
    key: string;
    motif: string;
    targets: FamilySummaryResponse[];
}

export interface FamilyResponse {
    exactGroups: number;
    key: string;
    motif: string;
    packages: PatternFamilyPackageResponse[];
    targetGroups: number;
}

export interface FamilySummaryResponse {
    key: string;
    packages: PatternFamilyPackageResponse[];
    puzzles: number;
}

export interface FavoritesResponse {
    games: GameRefResponse[];
}

export interface FeatureRatingResponse {
    feature: FeatureKey;
    high: number;
    low: number;
    rating: number | null;
    waiting: boolean;
}

export interface FeedbackBody {
    betterMove: RepertoireTrainerMoveBody | null;
    betterScore: ScoreBody | null;
    expected: RepertoireTrainerMoveBody;
    expectedScore: ScoreBody | null;
    note: string | null;
    played: RepertoireTrainerMoveBody;
    playedScore: ScoreBody | null;
    reply: RepertoireTrainerMoveBody | null;
    right: boolean;
}

export interface FilterResponse {
    highRating: number | null;
    lowRating: number | null;
    maxDeviation: number;
    minPlays: number;
    minPopularity: number;
}

export interface GameCard {
    analysis: Analysis;
    id: string;
    moves: number;
    opening: Opening | null;
    opponent: Opponent;
    ownerColor: string;
    ownerRating: number | null;
    ownerRatingChange: number | null;
    playedAt: string;
    rated: boolean;
    result: string;
    source: string;
    speed: string;
    timeControl: TimeControl;
    variant: string;
}

export interface GamePuzzleResponse {
    id: number;
    list: TrainingList | null;
    ply: number;
}

export interface GamePuzzlesResponse {
    puzzles: GamePuzzleResponse[];
}

export interface GameRefResponse {
    id: string;
    source: GameSite;
}

export interface GameResponse {
    ending: GuidedEnding | null;
    fen: string;
    id: number;
    lastMove: string | null;
    lastMoveSan: string | null;
    moves: GuidedGameMoveResponse[];
    openingPlies: number;
    opponent: OpponentResponse;
    ownerSide: PlayerColor;
    phase: GuidedPhase;
    ply: number;
    previousFen: string | null;
    rating: number;
    result: GuidedResult | null;
    retriedHere: GuidedGameAttemptResponse[];
    saved: boolean;
    startFen: string;
    title: string | null;
}

export interface GameReviewOpeningResponse {
    eco: string;
    name: string;
    ply: number;
}

export interface GameReviewReviewResponse {
    game: GameCard;
    initialFen: string;
    lowClocks: LowClock[];
    myMoves: VersionResponse | null;
    openings: GameReviewOpeningResponse[];
    opponentMoves: VersionResponse | null;
    phases: Phases | null;
    plies: Ply[];
    selected: SelectedResponse | null;
}

export interface GameRunResponse {
    runId: number;
    total: number;
}

export interface GameRunResultResponse {
    passed: boolean;
    solved: number;
}

export interface GameRunStepResponse {
    attempt: OwnPuzzleTrainingAttemptResponse | null;
    position: number;
    result: GameRunResultResponse | null;
    total: number;
}

export interface GameSummaryResponse {
    black: StudyPlayerResponse;
    id: string;
    white: StudyPlayerResponse;
    winner: PlayerColor | null;
    year: number | null;
}

export interface GapBody {
    afterSan: string | null;
    fen: string;
    games: number;
    kind: GapKind;
    path: string[];
    san: string | null;
    uci: string | null;
}

export interface GroupCountResponse {
    key: string;
    puzzles: number;
}

export interface GroupsResponse {
    openings: GroupCountResponse[];
    phases: GroupCountResponse[];
    tactics: GroupCountResponse[];
    total: number;
}

export interface GuidedGameAttemptResponse {
    answers: { [index: string]: AnswerResponse };
    attemptNumber: number;
    helpLevel: GuidedHelpLevel;
    move: string;
    moveSan: string;
    review: GuidedGameReviewResponse | null;
    state: GuidedAttemptState;
}

export interface GuidedGameMoveResponse {
    attempts: GuidedGameAttemptResponse[];
    byOwner: boolean;
    fen: string;
    manual: boolean;
    move: string;
    ply: number;
    reply: GuidedGameReplyResponse | null;
    san: string;
}

export interface GuidedGameReplyResponse {
    games: number;
    listed: number;
    rank: number;
}

export interface GuidedGameReviewResponse {
    answerLine: string[];
    answerLineSan: string[];
    bestLine: string[];
    bestLineSan: string[];
    label: string;
    lossPercentagePoints: number;
    mateEvent: string;
    secondLine: string[];
    secondLineSan: string[];
    whiteCpAfter: number | null;
    whiteExpectedAfter: number;
    whiteExpectedBefore: number;
    whiteMateAfter: number | null;
}

export interface GuidedGameSavedResponse {
    games: GuidedGameSummaryResponse[];
    ratings: RatingLimitsResponse;
}

export interface GuidedGameSummaryResponse {
    blunders: number;
    id: number;
    inaccuracies: number;
    mistakes: number;
    opponent: OpponentResponse;
    ownerSide: PlayerColor;
    phase: GuidedPhase;
    plies: number;
    rating: number;
    result: GuidedResult | null;
    retries: number;
    savedAtMs: number;
    title: string | null;
}

export interface HealthResponse {
    status: HealthStatus;
}

export interface HintResponse {
    fromSquare: string;
}

export interface ImportCreatedResponse {
    id: number;
}

export interface ImportDetailResponse {
    createdAt: DateAsString;
    games: ImportedGameResponse[];
    id: number;
    positions: ImportedPositionResponse[];
    title: string;
}

export interface ImportedGameDetailResponse {
    game: ImportedGameResponse;
    importId: number;
    importTitle: string;
}

export interface ImportedGameResponse {
    black: string;
    blackRating: number | null;
    event: string | null;
    gameId: string;
    moves: number;
    playedOn: string | null;
    result: string;
    white: string;
    whiteRating: number | null;
}

export interface ImportedPositionResponse {
    comment: string | null;
    fen: string;
    name: string | null;
    number: number;
    progress: ImportProgress | null;
    solverMoves: number;
}

export interface ImportListResponse {
    imports: ImportSummaryResponse[];
}

export interface ImportMoveResponse {
    outcome: ImportMoveOutcome;
    reply: string | null;
}

export interface ImportPreviewResponse {
    games: number;
    positions: number;
    skipped: SkippedImportResponse[];
    skippedCount: number;
    withSolution: number;
}

export interface ImportResponse {
    completedAt: string | null;
    conflictingRecords: number;
    consumedBytes: number;
    downloadedBytes: number;
    failureCode: string | null;
    filteredRecords: number;
    id: number;
    insertedPuzzles: number;
    phase: Phase;
    processedRecords: number;
    rejectedRecords: number;
    removedPuzzles: number;
    retainedPuzzles: number;
    snapshotDate: string;
    sourceBytes: number;
    sourceDeleted: boolean;
    startedAt: string;
    unchangedPuzzles: number;
    updatedAt: string;
    updatedPuzzles: number;
}

export interface ImportSolutionResponse {
    moves: string[];
}

export interface ImportSummaryResponse {
    createdAt: DateAsString;
    done: number;
    games: number;
    id: number;
    positions: number;
    title: string;
}

export interface IndexEntryBody {
    excerpt: string;
    fen: string;
    moves: string[];
    opening: string | null;
    source: NoteSource;
    title: string | null;
    uciMoves: string[];
}

export interface IndexResponse {
    entries: IndexEntryBody[];
}

export interface IssueResponse {
    externalId: string | null;
    kind: IssueKind;
    reason: string;
    recordNumber: number;
}

export interface JobResponse {
    failure: JobFailure | null;
    finishedAt: string | null;
    gameId: string;
    judged: number;
    pass: JobPass;
    perspective: JobPerspective;
    source: GameSite;
    startedAt: string;
    state: JobState;
    total: number;
    versionIds: number[];
}

export interface JudgedMove {
    after: Line[];
    afterTerminal: string;
    before: Line[];
    bestMove: string;
    bestMoveSan: string | null;
    expectedAfter: number;
    expectedBefore: number;
    fenBefore: string;
    label: string;
    loss: number;
    mateEvent: string;
    onlyMove: OnlyMove | null;
    pass: string;
    phase: string;
    playedBest: boolean;
    ply: number;
    positional: Positional | null;
    san: string;
    tactics: Tactic[];
    uci: string;
}

export interface JudgementResponse {
    answerLine: PlaythroughMoveResponse[];
    bestLine: PlaythroughMoveResponse[];
    ending: PlaythroughEnding;
    label: MoveLabel;
    lossPercentagePoints: number;
    mateEvent: MateEvent;
    playedBest: boolean;
    review: JudgedMove;
    scoreAfter: ScoreResponse | null;
    scoreBefore: ScoreResponse;
    whiteExpectedAfter: number;
    whiteExpectedBefore: number;
}

export interface LastRestoreResponse {
    at: DateAsString;
    backup: string;
    failure: RestoreFailure | null;
    safetyBackup: string | null;
}

export interface LeftMoveResponse {
    byOwner: boolean;
    color: PlayerColor;
    fenBefore: string;
    mainMoves: MainMoveResponse[];
    playedGames: number | null;
    ply: number;
    positionGames: number;
    san: string;
    uci: string;
}

export interface LeftTheoryResponse {
    checkedPlies: number;
    database: TheoryDatabase;
    move: LeftMoveResponse | null;
    ratingGroup: number | null;
    stale: boolean;
    status: TheoryStatus;
}

export interface LevelResponse {
    automatic: boolean;
    features: FeatureRatingResponse[];
    high: number;
    lichess: LichessRatingResponse | null;
    low: number;
    rating: number;
    source: LevelSource;
    unused: RangeResponse[];
    waiting: boolean;
}

export interface LichessExplorerResponse {
    fetchedAt: DateAsString;
    moves: LichessMoveResponse[];
    opening: OpeningExplorerOpeningResponse | null;
    results: ResultsResponse;
    stale: boolean;
    topGames: TopGameResponse[];
}

export interface LichessGameRetrievalRetrievalResponse {
    before: string | null;
    created: number;
    received: number;
    rejected: number;
    requested: number;
    unchanged: number;
    updated: number;
}

export interface LichessMoveResponse {
    averageRating: number | null;
    opening: OpeningExplorerOpeningResponse | null;
    results: ResultsResponse;
    san: string;
    uci: string;
}

export interface LichessRatingResponse {
    best: number;
    checkedAt: string;
    current: number;
}

export interface LichessSessionSessionResponse {
    account: Account | null;
    connected: boolean;
}

export interface Line {
    cp: number | null;
    draw: number;
    loss: number;
    mate: number | null;
    move: string;
    moveSan: string;
    pv: string[];
    pvSan: string[];
    win: number;
}

export interface LineAtBody {
    comment: string | null;
    next: string[];
    ply: number;
}

export interface LineMoveResponse {
    fen: string;
    san: string;
    uci: string;
}

export interface LineResponse {
    fen: string;
    moves: LineMoveResponse[];
    start: string;
}

export interface ListCountResponse {
    list: TrainingList;
    puzzles: number;
}

export interface LowClock {
    ply: number;
    secondsLeft: number;
}

export interface MainLineMoveResponse {
    fen: string;
    games: number;
    san: string;
    uci: string;
}

export interface MainMoveResponse {
    games: number;
    san: string;
    uci: string;
}

export interface MasteredResponse {
    categories: CategoryResponse[];
    total: number;
}

export interface MastersGameResponse {
    black: StudyPlayerResponse;
    event: string | null;
    id: string;
    moves: StudyMoveResponse[];
    result: MastersResult;
    totalPlies: number;
    white: StudyPlayerResponse;
    year: number | null;
}

export interface MatchBody {
    chapterIndex: number;
    chapterName: string;
    chapterUrl: string;
    main: LineAtBody | null;
    sideLineCount: number;
    sideLines: SideLineAtBody[];
    start: string;
    study: StudyBody;
}

export interface MatchesBody {
    chapterCount: number;
    matches: MatchBody[];
}

export interface MotifsResponse {
    motifs: FamiliesResponse[];
}

export interface MoveNoteResponse {
    causes: MoveCause[];
    ply: number;
    takeaway: string;
    whyBad: string;
    whyBetter: string;
    whyPlayed: string;
}

export interface MoveNotesResponse {
    notes: MoveNoteResponse[];
}

export interface MovePlayedResponse {
    judgement: JudgementResponse;
    lichessFailed: boolean;
    move: PlaythroughMoveResponse;
    reply: PlaythroughReplyResponse | null;
    theory: boolean;
}

export interface MyGamesGameResponse {
    id: string;
    nextSan: string | null;
    opponentName: string;
    opponentRating: number | null;
    ownerColor: PlayerColor;
    ownerResult: GameOutcome;
    playedAt: DateAsString;
    source: GameSite;
    speed: GameSpeed;
}

export interface MyGamesMoveResponse {
    results: ResultsResponse;
    san: string;
    uci: string;
}

export interface MyGamesResponse {
    moves: MyGamesMoveResponse[];
    recentGames: MyGamesGameResponse[];
    results: ResultsResponse;
}

export interface NewBySourceResponse {
    bot: number;
    chesscom: number;
    lichess: number;
}

export interface NoteBody {
    opening: string | null;
    source: NoteSource;
    starter: OpeningNotesStarterBody | null;
    text: string;
    title: string | null;
    updatedAt: DateAsString | null;
}

export interface NoteResponse {
    note: NoteBody | null;
}

export interface Observation {
    best: number;
    feature: string;
    played: number;
    side: string;
    squares: string[];
}

export interface OnlyMove {
    gap: number;
    nextBestMove: string;
    nextBestSan: string;
}

export interface OpenedMove {
    by: MoveBy;
    judgement: JudgementResponse | null;
    lichessFailed: boolean;
    move: PlaythroughMoveResponse;
    reply: PlaythroughReplyResponse | null;
    theory: boolean;
}

export interface OpenedResponse {
    moves: OpenedMove[];
    playthrough: SavedPlaythroughsSummaryResponse;
}

export interface Opening {
    eco: string;
    name: string | null;
}

export interface OpeningCardBody {
    key: string;
    name: string;
    variations: CardVariationBody[];
}

export interface OpeningCardsResponse {
    cards: OpeningCardBody[];
}

export interface OpeningExplorerOpeningResponse {
    eco: string;
    name: string;
}

export interface OpeningExplorerPlayerResponse {
    name: string;
    rating: number | null;
    title: string | null;
}

export interface OpeningNotesStarterBody {
    moves: string[];
    opening: string;
    text: string;
    title: string;
}

export interface OpeningsPuzzlesMoveResponse {
    san: string;
    uci: string;
}

export interface OpeningsPuzzlesNextResponse {
    attempt: PuzzleAttemptAttemptResponse;
    position: number;
    progress: OpeningsPuzzlesPackageResponse;
}

export interface OpeningsPuzzlesOpeningResponse {
    key: string;
    name: string;
    percentDone: number;
    side: Side;
    variations: OpeningsPuzzlesVariationResponse[];
}

export interface OpeningsPuzzlesOverviewResponse {
    high: number;
    low: number;
    openings: OpeningsPuzzlesOpeningResponse[];
    preparing: boolean;
}

export interface OpeningsPuzzlesPackageResponse {
    done: number;
    percentDone: number;
    percentSolvedClean: number;
    phase: VariationPhase;
    puzzles: number;
    solvedClean: number;
}

export interface OpeningsPuzzlesVariationResponse {
    key: string;
    name: string;
    packages: OpeningsPuzzlesPackageResponse[];
    percentDone: number;
    puzzles: number;
}

export interface OpeningSummary {
    key: string;
    name: string;
    side: Side;
}

export interface Opponent {
    aiLevel: number | null;
    name: string;
    rating: number | null;
    title: string | null;
    type: string;
}

export interface OpponentResponse {
    from: number | null;
    kind: OpponentKind;
    to: number | null;
}

export interface OwnPuzzleTrainingAttemptResponse {
    attemptId: number;
    currentList: TrainingList | null;
    fastSolveLimitMillis: number;
    ownerMoves: number;
    positionFen: string;
    previousMove: string | null;
    puzzle: PuzzleResponse;
}

export interface OwnPuzzleTrainingCompletionResponse {
    elapsedMillis: number;
    fastSolveLimitMillis: number;
    hintUsed: boolean;
    list: TrainingList;
    previousList: TrainingList | null;
    sourceGame: SourceGameResponse;
    strikes: number;
    successes: number;
    wrongMoves: number;
}

export interface OwnPuzzleTrainingOverviewResponse {
    discarded: number;
    groups: GroupsResponse;
    lists: ListCountResponse[];
    newBySource: NewBySourceResponse;
    newPuzzles: number;
}

export interface PackagesResponse {
    opening: string | null;
    packages: VariationPuzzlesPackageResponse[];
    source: SourceResponse | null;
}

export interface PageBody {
    fetchedAt: DateAsString;
    license: string;
    plies: number;
    stale: boolean;
    text: string;
    title: string;
    url: string;
}

export interface PageResponse {
    puzzles: PuzzleResponse[];
    total: number;
}

export interface PatternFamilyNextResponse {
    attempt: PuzzleAttemptAttemptResponse;
    progress: PatternFamilyProgressResponse;
}

export interface PatternFamilyPackageResponse {
    high: number;
    key: string;
    low: number;
    progress: PatternFamilyProgressResponse | null;
    puzzles: number;
}

export interface PatternFamilyProgressResponse {
    lastRating: number;
    presented: number;
}

export interface Perf {
    games: number;
    rating: number;
}

export interface Perfs {
    blitz: Perf;
    bullet: Perf;
    classical: Perf;
    correspondence: Perf;
    puzzle: Perf;
    rapid: Perf;
}

export interface Phases {
    endgameStart: number | null;
    middlegameStart: number;
    source: string;
}

export interface PhaseStatistics {
    averageCentipawnLoss: number;
    averageLoss: number;
    blunders: number;
    inaccuracies: number;
    mistakes: number;
    moves: number;
}

export interface PlaythroughMoveResponse {
    fen: string;
    san: string;
    uci: string;
}

export interface PlaythroughReplyResponse {
    ending: PlaythroughEnding;
    evaluation: EvaluationResponse | null;
    fen: string;
    games: number | null;
    san: string;
    source: ReplySource;
    uci: string;
}

export interface Ply {
    color: string;
    fen: string;
    ply: number;
    san: string;
    uci: string;
}

export interface Positional {
    observations: Observation[];
    plies: number;
}

export interface PositionEvaluation {
    index: number;
    whiteCp: number | null;
    whiteExpected: number;
    whiteMate: number | null;
}

export interface PreviewResponse {
    databaseBytes: number | null;
    keptForHistory: number;
    placesReset: number;
    puzzles: number | null;
    removedPuzzles: number;
}

export interface ProfileBody {
    createdAt: DateAsString;
    displayName: string;
    lichessAccount: string | null;
}

export interface ProfileProfileResponse {
    profile: ProfileBody | null;
}

export interface PuzzleAttemptAttemptResponse {
    attemptId: number;
    currentList: TrainingList | null;
    externalId: string;
    fastSolveLimitMillis: number;
    ownerMoves: number;
    positionFen: string;
    puzzleId: number;
    rating: number;
    setupMove: string;
}

export interface PuzzleAttemptCompletionResponse {
    elapsedMillis: number;
    fastSolveLimitMillis: number;
    gameUrl: string;
    hintUsed: boolean;
    list: TrainingList;
    previousList: TrainingList | null;
    strikes: number;
    successes: number;
    themes: string[];
    wrongMoves: number;
}

export interface PuzzleAttemptMoveResponse<C> {
    completion: C | null;
    opponentReply: string | null;
    outcome: MoveOutcome;
    wrongMoves: number;
}

export interface PuzzleAttemptSessionResponse {
    list: TrainingList;
    sessionId: number;
    total: number;
}

export interface PuzzleResponse {
    gamePlayedAt: string;
    id: number;
    label: OwnLabel;
    openingFamily: string;
    openingName: string | null;
    phase: OwnPhase;
    sourceGame: SourceGameResponse;
    tactics: TacticResponse[];
}

export interface RangeResponse {
    high: number;
    low: number;
}

export interface RatingContextResponse {
    botRecord: BotRecordResponse;
    ratings: SpeedRatingResponse[];
}

export interface RatingLimitsResponse {
    highest: number;
    lowest: number;
    standard: number;
}

export interface RatingPointResponse {
    playedAt: string;
    rating: number;
}

export interface Ratings {
    blitz: number | null;
    bullet: number | null;
    classical: number | null;
    correspondence: number | null;
    rapid: number | null;
}

export interface RepertoireCheckResponse {
    departure: RepertoireDepartureResponse | null;
}

export interface RepertoireDepartureResponse {
    byOwner: boolean;
    lineEnded: boolean;
    name: string;
    ply: number;
    prepared: string[];
    repertoireId: number;
    san: string;
}

export interface RepertoireListResponse {
    limit: number;
    repertoires: RepertoireSummaryBody[];
}

export interface RepertoireMoveBody {
    from: string;
    ownerMove: boolean;
    san: string;
    to: string;
    uci: string;
}

export interface RepertoireSummaryBody {
    color: RepertoireColor;
    coverageTarget: number;
    id: number;
    moveCount: number;
    name: string;
    startMoves: string[];
    updatedAt: DateAsString;
}

export interface RepertoireTrainerMoveBody {
    san: string;
    uci: string;
}

export interface RepertoireTrainerSummaryBody {
    answered: number;
    finished: boolean;
    known: number;
    learned: number;
    newPositions: number;
    repertoireId: number;
    rightFirst: number;
    sessionId: number;
    weakest: WeakBody[];
}

export interface RepetitionResponse {
    lists: ListCountResponse[];
}

export interface ReplyPlayedResponse {
    lichessFailed: boolean;
    reply: PlaythroughReplyResponse;
    theory: boolean;
}

export interface Response {
    answers: { [P in Step]?: Answer };
    move: string;
    moveNotSure: boolean;
}

export interface ResultsResponse {
    black: number;
    draws: number;
    white: number;
}

export interface RevealResponse<C> {
    completion: C;
    remainingMoves: string[];
}

export interface SavedPlaythroughsListResponse {
    playthroughs: SavedPlaythroughsSummaryResponse[];
}

export interface SavedPlaythroughsSavedResponse {
    id: number;
}

export interface SavedPlaythroughsSummaryResponse {
    blunders: number;
    id: number;
    inaccuracies: number;
    mistakes: number;
    ownerSide: PlayerColor;
    plies: number;
    savedAt: DateAsString;
    startFen: string;
    title: string | null;
}

export interface ScoreBody {
    centipawns: number | null;
    mate: number | null;
}

export interface ScoreResponse {
    centipawns: number | null;
    mate: number | null;
}

export interface SelectedResponse {
    analyzedColor: PlayerColor;
    completedAt: string;
    currentProfile: boolean;
    deepNodes: number;
    engineName: string;
    evaluations: PositionEvaluation[];
    moves: JudgedMove[];
    quickNodes: number;
    side: ReviewSide;
    statistics: Statistics;
    versionId: number;
}

export interface SessionAttemptResponse<A> {
    attempt: A;
    position: number;
    total: number;
}

export interface SideLineAtBody {
    at: LineAtBody;
    branchPly: number;
    firstSan: string;
    line: number;
}

export interface SkippedImportResponse {
    detail: string | null;
    label: string;
    number: number;
    reason: ImportSkipReason;
}

export interface SourceGameResponse {
    gameId: string;
    ply: number;
    source: OwnGameSource;
}

export interface SourceResponse {
    key: string;
    kind: SourceKind;
    name: string;
}

export interface SourcesBody {
    limit: number;
    starters: StudySourcesStarterBody[];
    studies: StudyBody[];
}

export interface SpeedRatingResponse {
    gamesCounted: number;
    latestChange: number | null;
    points: RatingPointResponse[];
    speed: GameSpeed;
}

export interface StartGameResponse {
    favorite: boolean;
    game: GameCard;
}

export interface StartGamesResponse {
    favorites: StartGameResponse[];
    recent: StartGameResponse[];
}

export interface Statistics {
    averageCentipawnLoss: number;
    averageLoss: number;
    blunders: number;
    byPhase: { [index: string]: PhaseStatistics };
    inaccuracies: number;
    mistakes: number;
    moves: number;
}

export interface StorageResponse {
    compactFreeBytes: number;
    databaseBytes: number;
    reclaimableBytes: number;
    requiredFreeBytes: number;
    usableBytes: number;
}

export interface StoredResponse {
    downloadChecksum: string;
    importedAt: string;
    importerVersion: string;
    recordCount: number;
    snapshotDate: string;
    sourceUrl: string;
}

export interface StudyBody {
    author: string | null;
    chapters: number;
    fetchedAt: DateAsString;
    id: string;
    name: string;
    sideLines: number | null;
    sideLinesLeftOut: number;
    url: string;
}

export interface StudyMoveResponse {
    fen: string;
    san: string;
    uci: string;
}

export interface StudyOpeningResponse {
    eco: string;
    name: string;
}

export interface StudyPlayerResponse {
    name: string;
    rating: number | null;
    title: string | null;
}

export interface StudySourcesStarterBody {
    added: boolean;
    author: string;
    id: string;
    name: string;
    opening: string;
    url: string;
}

export interface StudyVariationResponse {
    ending: StudyEnding;
    fen: string;
    games: GameSummaryResponse[];
    mainLine: MainLineMoveResponse[];
    mainLineOpening: StudyOpeningResponse | null;
    opening: StudyOpeningResponse | null;
    positionGames: number;
    stale: boolean;
    start: string;
    variation: StudyMoveResponse[];
}

export interface Tactic {
    kind: string;
    lineIndex: number | null;
    piece: string | null;
    square: string | null;
    targets: string[];
    theme: string;
}

export interface TacticResponse {
    kind: OwnTacticKind;
    theme: string;
}

export interface ThemeResponse {
    cycle: number;
    done: number;
    solved: number;
    theme: string;
}

export interface ThemesResponse {
    themes: ThemeResponse[];
}

export interface TimeControl {
    daysPerTurn: number | null;
    incrementSeconds: number | null;
    initialSeconds: number | null;
    label: string;
}

export interface TopGameResponse {
    black: OpeningExplorerPlayerResponse;
    id: string;
    uci: string;
    white: OpeningExplorerPlayerResponse;
    winner: PlayerColor | null;
    year: number | null;
}

export interface UnusedResponse {
    bytes: number;
    puzzles: number;
}

export interface VariationDetailResponse {
    high: number;
    low: number;
    opening: OpeningSummary;
    preparing: boolean;
    startingFen: string;
    startingLine: OpeningsPuzzlesMoveResponse[];
    variation: OpeningsPuzzlesVariationResponse;
}

export interface VariationPuzzlesNextResponse {
    attempt: PuzzleAttemptAttemptResponse;
    progress: VariationPuzzlesProgressResponse;
}

export interface VariationPuzzlesPackageResponse {
    high: number;
    low: number;
    phase: VariationPhase;
    progress: VariationPuzzlesProgressResponse | null;
    puzzles: number;
}

export interface VariationPuzzlesProgressResponse {
    lastRating: number;
    presented: number;
}

export interface Version {
    blunders: number;
    completedAt: string;
    currentProfile: boolean;
    id: number;
    inaccuracies: number;
    mistakes: number;
    moves: number;
}

export interface VersionResponse {
    browserMade: boolean;
    completedAt: string;
    currentProfile: boolean;
    id: number;
}

export interface WeakBody {
    fen: string;
    line: string[];
    right: number;
    wrong: number;
}

export interface WikibooksBody {
    page: PageBody | null;
    status: WikibooksStatus;
}

export interface WoodpeckerAttemptResponse {
    attemptId: number;
    cycle: number;
    position: number;
    positionFen: string;
    setupMove: string;
    size: number;
}

export interface WoodpeckerCycleResponse {
    days: number;
    done: number;
    elapsedMillis: number;
    finishedAt: string | null;
    maxPoints: number;
    number: number;
    points: number;
    solved: number;
    startedAt: string | null;
    targetDays: number;
    targetMillis: number | null;
}

export interface WoodpeckerKindResponse {
    current: WoodpeckerSetResponse | null;
    earlier: WoodpeckerSetResponse[];
    kind: WoodpeckerKind;
}

export interface WoodpeckerResponse {
    high: number;
    kinds: WoodpeckerKindResponse[];
    library: WoodpeckerLibrary;
    low: number;
}

export interface WoodpeckerResultResponse {
    cycleOver: boolean;
    elapsedMillis: number;
    gameUrl: string;
    maxPoints: number;
    points: number;
    remainingMoves: string[];
}

export interface WoodpeckerSetResponse {
    createdAt: string;
    cycles: WoodpeckerCycleResponse[];
    high: number;
    id: number;
    low: number;
    ratingChanged: boolean;
    size: number;
    status: WoodpeckerStatus;
}

export interface WoodpeckerStepResponse {
    opponentReply: string | null;
    outcome: WoodpeckerOutcome;
    result: WoodpeckerResultResponse | null;
}

export type BotGameEnding = "checkmate" | "stalemate" | "insufficient_material" | "threefold_repetition" | "fifty_move_rule" | "move_limit" | "resignation" | "timeout";

export type BotGamePhase = "owner_to_move" | "bot_to_move" | "finished";

export type BotGroupType = "lichess_ai" | "bot_rating_band" | "bot_unrated";

export type CategoryKind = "theme" | "opening-family" | "opening-variation";

export type CompactionPhase = "checking" | "compacting" | "compacted" | "damaged" | "failed";

export type CoverageStop = "complete" | "rate_limited" | "unavailable" | "unfinished";

export type DateAsString = string;

export type EngineState = "not_checked" | "ready" | "not_installed" | "not_executable" | "unsupported_engine" | "not_responding" | "busy";

export type FeatureKey = "tactic_patterns" | "openings_puzzles" | "variation_puzzles" | "puzzles" | "woodpecker";

export type GameOutcome = "win" | "draw" | "loss";

export type GameSite = "lichess" | "chesscom" | "bot" | "import";

export type GameSpeed = "ultraBullet" | "bullet" | "blitz" | "rapid" | "classical" | "correspondence";

export type GapKind = "own_move" | "reply" | "unlisted";

export type GuidedAttemptState = "kept" | "retried";

export type GuidedEnding = "checkmate" | "stalemate" | "insufficient_material" | "threefold_repetition" | "fifty_move_rule" | "move_limit" | "stopped";

export type GuidedHelpLevel = "full" | "cues" | "none";

export type GuidedPhase = "owner_to_move" | "engine_to_move" | "finished";

export type GuidedResult = "white_wins" | "black_wins" | "draw" | "stopped";

export type HealthStatus = "ok";

export type ImportMoveOutcome = "correct" | "solved" | "wrong";

export type ImportProgress = "solved" | "shown" | "seen";

export type ImportSkipReason = "illegal_move" | "unreadable_position" | "other_variant" | "no_moves" | "too_long";

export type IssueKind = "rejected" | "conflict";

export type JobFailure = "engine_busy" | "engine_unavailable" | "engine_failed" | "profile_outdated" | "storage_failed";

export type JobPass = "starting" | "quick" | "deep" | "saving";

export type JobPerspective = "my_moves" | "opponent_moves" | "both";

export type JobState = "running" | "completed" | "failed" | "canceled";

export type LevelSource = "owner" | "lichess" | "default";

export type MastersResult = "1-0" | "0-1" | "1/2-1/2" | "*";

export type MateEvent = "none" | "missed_mate" | "allowed_mate";

export type MoveBy = "owner" | "other";

export type MoveCause = "missed_tactic" | "miscalculated" | "missed_threat" | "time_pressure" | "wrong_plan";

export type MoveLabel = "none" | "inaccuracy" | "mistake" | "blunder";

export type MoveOutcome = "correct" | "solved" | "wrong";

export type NoteSource = "starter" | "owner";

export type OpponentKind = "stockfish" | "common_replies";

export type OwnGameSource = "lichess" | "chesscom" | "bot" | "import";

export type OwnLabel = "inaccuracy" | "mistake" | "blunder";

export type OwnPhase = "opening" | "middlegame" | "endgame";

export type OwnTacticKind = "allowed" | "missed";

export type Phase = "downloading" | "importing" | "finalizing" | "paused" | "failed" | "verified";

export type PlayerColor = "white" | "black";

export type PlaythroughEnding = "none" | "checkmate" | "stalemate";

export type RepertoireColor = "white" | "black";

export type ReplySource = "masters" | "stockfish";

export type RestoreFailure = "backup_missing" | "backup_damaged" | "backup_newer" | "safety_backup_failed" | "replace_failed";

export type RetrievalMode = "new";

export type ReviewSide = "my_moves" | "opponent_moves";

export type Side = "white" | "black";

export type SourceKind = "opening_family" | "opening_variation";

export type Step = "READ" | "CHOOSE" | "TEST" | "VERIFY";

export type StudyEnding = "left_theory" | "repetition" | "ply_limit" | "interrupted";

export type TheoryDatabase = "lichess" | "masters";

export type TheoryStatus = "in_theory" | "left_theory";

export type TrainerProblem = "engine_no_profile" | "engine_profile_outdated" | "engine_busy" | "engine_unavailable" | "engine_failed" | "lichess_rate_limited" | "lichess_unavailable";

export type TrainerStage = "your_move" | "replay" | "pending" | "finished";

export type TrainingList = "hard_to_solve" | "wrong_moves" | "worth_repeating" | "retiring" | "mastered";

export type VariationPhase = "opening" | "middlegame";

export type WikibooksStatus = "found" | "none";

export type WoodpeckerKind = "mixed" | "middlegame" | "opening";

export type WoodpeckerLibrary = "ready" | "downloading" | "preparing" | "other_ratings";

export type WoodpeckerOutcome = "correct" | "solved" | "missed";

export type WoodpeckerStatus = "solving" | "time_up" | "resting" | "finished" | "closed";
