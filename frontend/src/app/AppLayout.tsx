// The layout route around every page: the header, the page title, and the workspace the current
// route's page renders into. It owns the Lichess session and hands it to pages through `<Outlet>`.
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useMatches } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../shared/api/queryClient'
import { useLocalProfile } from '../features/accounts/useLocalProfile'
import { usePuzzleLevel } from './usePuzzleLevel'
import styles from './App.module.css'
import { ReloadNeeded, type ConnectionProps } from './AccountPanels'
import { AppHeader } from './AppHeader'
import { PageFailure } from './PageFailure'
import { InstallKeyRequiredError, readCallbackNotice, readSession, SESSION_QUERY, type CallbackNotice, type SessionState } from './session'
import { useBrowserEngine } from './browserEngine'
import { DASHBOARD_PAGE, useHashAddress, type PageHandle, type Shell } from './shell'

export function AppLayout() {
  const hash = useHashAddress()
  // The deepest matched route describes the page; an address that names none shows the Dashboard.
  const handle = useMatches().at(-1)?.handle as PageHandle | undefined
  const page = handle?.page(hash) ?? DASHBOARD_PAGE

  // The page title, where Skip to content moves focus.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const queryClient = useQueryClient()
  const sessionQuery = useQuery({ queryKey: SESSION_QUERY, queryFn: ({ signal }) => readSession(signal) })
  // Checking while the session is read, also again after Try again; unavailable when it cannot be read.
  const session: SessionState = sessionQuery.isFetching || sessionQuery.isPending
    ? { kind: 'checking' }
    : sessionQuery.isError ? { kind: 'unavailable' } : sessionQuery.data
  // Created without asking the first time, named after the Chess.com or Lichess account if any.
  const { profile, access: profileAccess } = useLocalProfile(sessionQuery.isPending ? { kind: 'checking' }
    : sessionQuery.data?.kind === 'connected' ? { kind: 'connected', username: sessionQuery.data.account.username }
      : { kind: 'none' })
  usePuzzleLevel(profile !== null && session.kind !== 'checking', session.kind === 'connected' ? session.account.id : null)
  // Pages open with the local profile and never wait for Lichess (docs/specs/no-account-needed.md,
  // rule 1). A connected session also opens them, as the server then answers for that account
  // while the profile cannot be read.
  const access = session.kind === 'connected' ? 'connected' : profileAccess
  useBrowserEngine(access === 'connected')
  const accountKey = profile !== null ? 'profile' : session.kind === 'connected' ? session.account.id : profileAccess
  const setSession = useCallback((next: SessionState) => {
    void storeResult(queryClient, SESSION_QUERY, next)
  }, [queryClient])
  const [accountAction, setAccountAction] = useState<ConnectionProps['action']>('idle')
  const [accountError, setAccountError] = useState<string | null>(null)
  const [callbackNotice, setCallbackNotice] = useState<CallbackNotice | null>(readCallbackNotice)

  const retrySession = () => {
    setAccountError(null)
    void sessionQuery.refetch()
  }

  const handleCatalogSessionFailure = useCallback(
    (failure: 'not_connected' | 'session_unavailable') => {
      setAccountError(null)
      setSession(failure === 'not_connected' ? { kind: 'disconnected' } : { kind: 'unavailable' })
    },
    [setSession],
  )

  // The callback's result is shown once; the address loses it, keeping the router's history entry.
  useEffect(() => {
    if (!callbackNotice) return
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.hash}`)
  }, [callbackNotice])

  const logout = async () => {
    setAccountAction('logging-out')
    setAccountError(null)

    try {
      const response = await fetch('/api/lichess/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error('Logout request failed')
      // Nothing read for the account stays in memory once it has logged out.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_QUERY[0] })
      setSession({ kind: 'disconnected' })
    } catch {
      setAccountError('Logout did not complete. Check the local backend and try again.')
    } finally {
      setAccountAction('idle')
    }
  }

  if (sessionQuery.error instanceof InstallKeyRequiredError) return <ReloadNeeded />

  const shell: Shell = {
    access,
    accountKey,
    session,
    profile,
    onSessionFailure: handleCatalogSessionFailure,
    connection: {
      session,
      action: accountAction,
      error: accountError,
      onConnect: () => setAccountAction('connecting'),
      onLogout: logout,
      onRetry: retrySession,
    },
    callbackNotice,
    dismissCallbackNotice: () => setCallbackNotice(null),
  }
  const centered = page.centered ?? false
  return (
    <div className={styles.shell}>
      {/* The first Tab stop: past the menu to the page's title (docs/specs/accessibility.md). */}
      <button className={styles.skipLink} type="button" onClick={() => titleRef.current?.focus()}>
        Skip to content
      </button>
      <AppHeader section={page.section} hash={hash} />

      <div className={styles.mainFrame}>
        <div className={styles.pageTitle} data-centered={centered}>
          <h1 ref={titleRef} tabIndex={-1}>{page.title}</h1>
        </div>

        <main className={styles.workspace}>
          <div className={styles.workspaceStack} data-centered={centered} data-wide={centered || (page.wide ?? false)}>
            <PageFailure address={hash}>
              <Suspense fallback={<p className={styles.pageLoading} role="status">Opening the page…</p>}>
                <Outlet context={shell} />
              </Suspense>
            </PageFailure>
          </div>
        </main>
      </div>
    </div>
  )
}
