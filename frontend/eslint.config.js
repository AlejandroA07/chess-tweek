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
    'gameCatalog', 'gameLists', 'gameRef', 'gameRetrieval', 'reviewData', 'tacticText',
  ],
  openings: [
    'MyOpenings', 'Playthrough', 'openingExplorer', 'playthroughTree', 'studyText', 'useEngineRequest',
    // Styles that VariationPuzzles and ThinkingGuide reuse; moving them to shared/ui changes the
    // cascade order across lazily loaded pages, so it waits for a visual check.
    'OpeningStudy.module.css', 'Openings.module.css', 'Playthrough.module.css',
  ],
  practice: ['thinkingPracticeParts', 'trainingRoutes'],
  puzzles: [
    'ForkFamilies', 'GuidedReasoning', 'OpeningsPuzzles', 'PuzzlePlayer', 'ReasoningQuestions',
    'VariationPuzzles', 'dashboardText', 'forkFamiliesApi', 'openingsPuzzlesApi', 'ownPuzzleApi',
    'puzzleCorpus', 'puzzles',
  ],
  admin: [],
}
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const allowed = Object.entries(publicFiles)
  .flatMap(([feature, files]) => files.map((file) => escape(`${feature}/${file}`)))
  .join('|')
const outsideShared = {
  regex: '^\\.\\./\\.\\./(?!shared/)',
  message: 'Only shared and the feature folders sit below app; import shared, not app.',
}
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
    },
  },
)
