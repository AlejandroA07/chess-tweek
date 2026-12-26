// Settings: what is set up, then you, your accounts, and the tools (docs/specs/platform-upgrade.md,
// Parts 2.4 and 2.5).
import { lazy } from 'react'
import { ConnectionPanel } from '../AccountPanels'
import { useShell } from '../shell'
import { AccountPending } from '../../shared/ui/AccountPending'

const AdminBackups = lazy(() => import('../../features/admin/AdminBackups').then((m) => ({ default: m.AdminBackups })))
const AdminChessCom = lazy(() => import('../../features/admin/AdminChessCom').then((m) => ({ default: m.AdminChessCom })))
const AdminEngine = lazy(() => import('../../features/admin/AdminEngine').then((m) => ({ default: m.AdminEngine })))
const AdminGames = lazy(() => import('../../features/admin/AdminGames').then((m) => ({ default: m.AdminGames })))
const AdminPuzzleCorpus = lazy(() => import('../../features/admin/AdminPuzzleCorpus').then((m) => ({ default: m.AdminPuzzleCorpus })))
const DeletedGames = lazy(() => import('../../features/admin/DeletedGames').then((m) => ({ default: m.DeletedGames })))
const PlayerRating = lazy(() => import('../../features/admin/PlayerRating').then((m) => ({ default: m.PlayerRating })))
const ProfileSettings = lazy(() => import('../../features/admin/ProfileSettings').then((m) => ({ default: m.ProfileSettings })))
const SetupStatus = lazy(() => import('../../features/admin/SetupStatus').then((m) => ({ default: m.SetupStatus })))

export function SettingsPage() {
  const { access, session, profile, onSessionFailure, connection } = useShell()
  if (access !== 'connected') {
    return (
      <>
        <ConnectionPanel {...connection} />
        <AccountPending access={access} />
      </>
    )
  }
  return (
    <>
      <SetupStatus lichess={session.kind === 'connected' ? { kind: 'connected', username: session.account.username } : session} />
      {profile !== null && (
        <ProfileSettings
          profile={profile}
          connectedLichess={session.kind === 'connected' ? { id: session.account.id, username: session.account.username } : null}
        />
      )}
      <PlayerRating />
      <ConnectionPanel {...connection} />
      <AdminChessCom onSessionFailure={onSessionFailure} />
      <AdminGames
        lichessUsername={session.kind === 'connected' ? session.account.username : null}
        onSessionFailure={onSessionFailure}
      />
      <DeletedGames onSessionFailure={onSessionFailure} />
      <AdminEngine onSessionFailure={onSessionFailure} />
      <AdminBackups onSessionFailure={onSessionFailure} />
      <AdminPuzzleCorpus onSessionFailure={onSessionFailure} />
    </>
  )
}
