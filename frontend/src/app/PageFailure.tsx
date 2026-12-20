import { Component, type ReactNode } from 'react'
import styles from './App.module.css'

type Props = { address: string; children: ReactNode }
type State = { failed: boolean; failedAddress: string | null }

/**
 * Catches a page that cannot load or render, so the shell says so instead of waiting on "Opening
 * the page…" or going blank. The usual cause is a page file missing after the app was rebuilt
 * while this tab was open; reloading fetches the current files. Opening another address tries
 * again. It is not keyed by address, since pages such as the explorer change the address on every
 * move and must keep their state.
 */
export class PageFailure extends Component<Props, State> {
  state: State = { failed: false, failedAddress: null }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.failed && state.failedAddress !== null && props.address !== state.failedAddress) {
      return { failed: false, failedAddress: null }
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
        <p>Chess Tweek may have been updated while this tab was open. Reload to get the latest version.</p>
        <button className={styles.primaryButton} type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </section>
    )
  }
}
