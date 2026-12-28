// Frontend lint rules (docs/specs/platform-upgrade.md, Part 1.3).
// Every warning is fixed, never silenced: comments in the code cannot turn a rule off
// (noInlineConfig), and `pnpm lint` fails on any warning (--max-warnings 0).
import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

// Feature boundaries (docs/specs/platform-upgrade.md, "The frontend mirrors it"). A feature imports
// its own files, shared, and only these files of another feature. They are listed by name rather
// than re-exported from an index file, so importing one never pulls another page's screens or
// styles into a chunk. Tests may import anything.
const publicFiles = {
  accounts: ['profileApi'],
  games: [
    'CoachPanel', 'FavoriteStar', 'GameRetrievalPanel', 'chessComPlayer', 'coach', 'favoriteGames',
    'deletedGames', 'gameCatalog', 'gameLists', 'gameRef', 'gameRetrieval', 'reviewData', 'tacticText',
  ],
  imported: ['importApi', 'importedRoutes', 'importText'],
  openings: ['savedOpenings', 'openingsRoutes', 'openingExplorer', 'explorerRoutes', 'repertoireRoutes', 'studyText', 'PositionReading', 'YourNotes'],
  practice: ['explorerRoute', 'guidedGameApi', 'thinkingPracticeParts', 'trainingRoutes'],
  puzzles: [
    'TacticPatterns', 'GuidedReasoning', 'OpeningsPuzzles', 'PuzzlePlayer',
    'VariationPuzzles', 'dashboardText', 'tacticPatternsApi', 'tacticGroups', 'openingsPuzzlesApi', 'ownPuzzleApi',
    'puzzleCorpus', 'puzzles', 'Woodpecker', 'WoodpeckerPlayer', 'woodpeckerApi', 'woodpeckerText',
  ],
  admin: ['engine'],
}
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const allowed = Object.entries(publicFiles)
  .flatMap(([feature, files]) => files.map((file) => escape(`${feature}/${file}`)))
  .join('|')
const outsideShared = {
  regex: '^\\.\\./\\.\\./(?!shared/)',
  message: 'Only shared and the feature folders sit below app; import shared, not app.',
}
// no-restricted-imports sees only static imports: an import() that leaves the folder, or whose
// address is computed, is refused outright, so it cannot bypass publicFiles. Pages load lazily from app.
const dynamicImportsStayInside = (message) => ['error',
  { selector: 'ImportExpression[source.value=/^\\.\\./]', message },
  { selector: "ImportExpression[source.type!='Literal']", message },
]
const featureBoundaries = {
  'no-restricted-imports': ['error', {
    patterns: [
      outsideShared,
      {
        regex: `^\\.\\./(?!(?:${allowed})$)[^./][^/]*/`,
        message: 'Import another feature only through a file listed in publicFiles in eslint.config.js.',
      },
    ],
  }],
  'no-restricted-syntax': dynamicImportsStayInside(
    'A feature loads only files in its own folder with import(); import the rest statically.'),
}

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat['recommended-latest'],
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/features/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: featureBoundaries,
  },
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ regex: '^\\.\\./\\.\\./', message: 'shared depends on no feature and not on app.' }],
      }],
      'no-restricted-syntax': dynamicImportsStayInside(
        'shared loads only files in its own folder with import(); import the rest statically.'),
    },
  },
)
