// Imported: the owner's PGN and FEN imports, shown nowhere else (docs/specs/imported-page.md).
import { lazy } from 'react'
import { IMPORTED, importedRoute } from '../../features/imported/importedRoutes'
import { AccountPending } from '../../shared/ui/AccountPending'
import { useHashAddress, useShell, type PageHandle } from '../shell'
import { DashboardPage } from './DashboardPage'

const ImportedHome = lazy(() => import('../../features/imported/ImportedHome').then((m) => ({ default: m.ImportedHome })))
const ImportView = lazy(() => import('../../features/imported/ImportView').then((m) => ({ default: m.ImportView })))

export const importedHandle: PageHandle = {
  page: (hash) => {
    const route = importedRoute(hash)
    return route === null ? null : { section: IMPORTED, title: 'Imported', wide: route.kind === 'position' }
  },
}

export function ImportedPage() {
  const { access, accountKey, onSessionFailure } = useShell()
  const route = importedRoute(useHashAddress())
  if (route === null) return <DashboardPage />
  if (access !== 'connected') return <AccountPending access={access} />
  if (route.kind === 'home') return <ImportedHome key={accountKey} onSessionFailure={onSessionFailure} />
  return (
    <ImportView
      key={`${accountKey}:${route.importId}`}
      importId={route.importId}
      number={route.kind === 'position' ? route.number : null}
      onSessionFailure={onSessionFailure}
    />
  )
}
