// What the app shell hands its pages, and what each route tells the shell about its page.
import { useLocation, useOutletContext } from 'react-router'
import type { AccountAccess } from '../shared/ui/AccountPending'
import type { Profile } from '../features/accounts/profileApi'
import type { ConnectionProps } from './AccountPanels'
import type { CallbackNotice, SessionState } from './session'
import { DASHBOARD } from './navigation'

/** The session and connection state every page may need, passed down the layout's `<Outlet>`. */
export type Shell = {
  /** Whether the local account's data can be read; Lichess has its own `session` (docs/specs/no-account-needed.md). */
  access: AccountAccess
  /** Changes when the account changes, so pages keyed by it start fresh. */
  accountKey: string
  session: SessionState
  profile: Profile | null
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
  connection: ConnectionProps
  callbackNotice: CallbackNotice | null
  dismissCallbackNotice: () => void
}

/** The shell state, for a page rendered by the app's routes. */
export function useShell() {
  return useOutletContext<Shell>()
}

/**
 * The current address as the features' route parsers read it, `#/…`. The addresses stay hash
 * addresses under React Router, so links and bookmarks from before keep working.
 */
export function useHashAddress() {
  return `#${useLocation().pathname}`
}

/** How the shell frames a page: its header destination, title, and width. */
export type PageInfo = {
  /** The header destination the page belongs to, by its address. */
  section: string
  title: string
  /** Dashboards centre their title and cards in the window. */
  centered?: boolean
  wide?: boolean
}

/**
 * A route's `handle`: describes the page at an address, or null when the address names no page
 * of the route, which then shows the Dashboard like any unknown address.
 */
export type PageHandle = { page: (hash: string) => PageInfo | null }

export const DASHBOARD_PAGE: PageInfo = { section: DASHBOARD, title: 'Dashboard', centered: true }

/** A page that only names its section and title. */
export function fixedPage(page: PageInfo): PageHandle {
  return { page: () => page }
}
