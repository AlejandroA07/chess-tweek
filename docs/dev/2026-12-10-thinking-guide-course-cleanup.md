# Thinking Guide: retiring the old course backend (Part 4)

Scope: `docs/planning/15-thinking-guide.md`, decision 4 and Part 4. Part 1 removed the course frontend. This part removes what the server still served for it. Nothing changes on screen.

## Removed

- `GuidedCourses`, `GuidedCourseService`, and `GuidedCourseController` (the `/api/training/courses/…` endpoints).
- The course content: `grandmaster-thinking-method.json`, `CourseContent`, `CourseContentLoader`, and `CourseDefinition`.
- The progress store: `CourseProgressStore` and `JdbcCourseProgressStore`.
- The tests for all of these: `GuidedCourseControllerTest`, `GuidedCoursePersistenceTest`, and `CourseContentLoaderTest`.
- `PuzzleTraining.startForMethod`, `methodAttemptPuzzle`, and `Entry.METHOD`, which only the course used (owner request, 2026-12-10). Stored attempts with entry `method` stay valid: the entry is stored as text, and the database still allows it.
- `PuzzleTrainingServiceTest.aMethodAttemptAppliesTheGlobalRulesIncludingSolveTime`. Every rule it checked is tested elsewhere except one: a solve at exactly the fast-solve limit counts as fast. That check moved into the slow-solve test, on a random puzzle.
- The error codes only the course used: `lesson_not_found`, `lesson_incomplete`, `exercise_not_found`, and `exercise_not_resolved`.
- Migration V42 drops `training_course_exercise_attempt`, `training_course_exercise_progress`, and `training_course_lesson_progress`. The owner's lesson progress goes with them, by decision 4.

## Kept

- **The Puzzle Library's 12 exercise references** (`methodKey` "grandmaster-thinking-method" in `builtin-puzzle-library.json`, ADR-009). They keep those Lichess Puzzles in the built-in library, and the corpus lifecycle tests rely on them. `PuzzleLibrary.exercisePuzzle` still reads them.
- **Method attempts in the Training Lists:** `training_puzzle_attempt` rows with entry `method`.

## Tests changed

- `DatabaseFoundationTest`: 42 migrations, and no `training_course_%` table after them.
- `PuzzleLoopPersistenceTest` and `ThinkingPracticePersistenceTest` no longer list the dropped tables among those they must leave untouched.
- `PuzzleLibraryPersistenceTest` and `PuzzleCorpusLifecycleTest` name the course key themselves instead of reading it from `GuidedCourses`.
- ADR-008 in `02-architecture.md` is marked superseded.
