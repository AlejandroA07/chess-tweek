import { lazy, Suspense, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '../test/render'
import { PageFailure } from './PageFailure'

// A page whose file cannot be fetched, as after the app was rebuilt while the tab was open.
const MissingPage = lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))

function shell(address: string, page: ReactNode) {
  return (
    <PageFailure address={address}>
      <Suspense fallback={<p role="status">Opening the page…</p>}>{page}</Suspense>
    </PageFailure>
  )
}

describe('PageFailure', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says the page could not be opened instead of waiting forever', async () => {
    // React reports the caught error to the console; the test only needs the page's answer.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(shell('#/games', <MissingPage />))

    expect(await screen.findByRole('heading', { name: 'This page could not be opened' })).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('Reload to get the latest version.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('does not blame an update when a loaded page fails to render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    function BrokenPage(): ReactNode {
      throw new Error('Cannot read properties of undefined')
    }
    render(shell('#/games', <BrokenPage />))

    expect(await screen.findByRole('heading', { name: 'This page could not be opened' })).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong while showing it.')
    expect(screen.getByRole('alert')).not.toHaveTextContent('updated')
  })

  it('reloads the app from the Reload button', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    render(shell('#/games', <MissingPage />))

    fireEvent.click(await screen.findByRole('button', { name: 'Reload' }))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('tries again when another page is opened', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { rerender } = render(shell('#/games', <MissingPage />))
    await screen.findByRole('alert')

    rerender(shell('#/puzzles', <h2>Puzzles</h2>))
    expect(await screen.findByRole('heading', { name: 'Puzzles' })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a page that loads as usual', async () => {
    const WorkingPage = lazy(() => Promise.resolve({ default: () => <h2>Games</h2> }))
    render(shell('#/games', <WorkingPage />))

    expect(await screen.findByRole('heading', { name: 'Games' })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
