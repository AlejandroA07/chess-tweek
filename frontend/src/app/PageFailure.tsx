import { Component, type ReactNode } from 'react'
import styles from './App.module.css'

type Props = { address: string; children: ReactNode }
type State = { failed: boolean; missingFile: boolean; failedAddress: string | null }

// How browsers word a page file that could not be fetched: Chromium, Firefox, then Safari.
const MISSING_FILE = /dynamically imported module|Importing a module script failed/i

/**
 * Catches a page that cannot load or render, so the shell says so instead of waiting on "Opening
 * the page…" or going blank. The usual cause is a page file missing after the app was rebuilt
 * while this tab was open; reloading fetches the current files. Opening another address tries
 * again. Any other error while a page renders gets a neutral message, since reloading for a newer
 * version would not explain it. It is not keyed by address, since pages such as the explorer change the address on every
 * move and must keep their state.
 */
export class PageFailure extends Component<Props, State> {
  state: State = { failed: false, missingFile: false, failedAddress: null }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failed: true, missingFile: error instanceof Error && MISSING_FILE.test(error.message) }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.failed && state.failedAddress !== null && props.address !== state.failedAddress) {
      return { failed: false, missingFile: false, failedAddress: null }
    }
    return null
  }

  componentDidCatch() {
    this.setState({ failedAddress: this.props.address })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className={styles.connectionPanel} role="alert">
        <h2>This page could not be opened</h2>
        <p>
          {this.state.missingFile
            ? 'Chess Tweek may have been updated while this tab was open. Reload to get the latest version.'
            : 'Something went wrong while showing it. Reload to try again, or open another page.'}
        </p>
        <button className={styles.primaryButton} type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </section>
    )
  }
}
