// The Practice Games page under Games: the games saved in Practice positions, each reopening on
// its board (docs/specs/bot-games.md, decision 14).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { deleteGame, loadSavedGames } from './guidedGameApi'
import { SavedGuidedGames } from './GuidedGameSaved'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

export function PracticeGamesPanel({ onSessionFailure }: { onSessionFailure: SessionFailure }) {
  const query = useQuery({ queryKey: ['guided-game', 'saved'], queryFn: ({ signal }) => loadSavedGames(signal) })
  const lost = useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, lost === true)
  const [error, setError] = useState<string | null>(null)

  /** Deletes a saved game; true once it is gone. */
  const remove = async (id: number) => {
    setError(null)
    try {
      await deleteGame(id)
      await query.refetch()
      return true
    } catch (failure) {
      if (!reportSessionFailure(failure, onSessionFailure)) setError('The game could not be deleted. Try again.')
      return false
    }
  }

  return (
    <div className={styles.page}>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
      <SavedGuidedGames
        state={view.kind === 'error' ? 'failed' : view.kind}
        games={view.kind === 'ready' ? view.data : null}
        onRetry={() => void query.refetch()}
        onDelete={remove}
      />
    </div>
  )
}
