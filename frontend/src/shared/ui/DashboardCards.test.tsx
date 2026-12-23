import { fireEvent, renderWithRouter as render, screen } from '../../test/render'
import { describe, expect, it, vi } from 'vitest'
import { DashboardCards, type DashboardCard } from './DashboardCards'

const card = (title: string, status: DashboardCard['status']): DashboardCard =>
  ({ title, detail: `${title} detail`, href: `/${title.toLowerCase()}`, status })

describe('DashboardCards', () => {
  it('offers Try again under the cards when one failed, and reads again when pressed', () => {
    const onRetry = vi.fn()
    render(<DashboardCards
      label="Areas"
      disconnectedText="Connect"
      cards={[card('Games', { kind: 'ready', text: '3 games' }), card('Puzzles', { kind: 'failed' })]}
      onRetry={onRetry}
    />)

    expect(screen.getByRole('alert')).toHaveTextContent('Some of these could not be loaded.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('offers nothing when no card failed', () => {
    render(<DashboardCards
      label="Areas"
      disconnectedText="Connect"
      cards={[card('Games', { kind: 'ready', text: '3 games' }), card('Puzzles', { kind: 'loading' })]}
      onRetry={vi.fn()}
    />)

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('offers nothing without a way to read again, as while the connection is unavailable', () => {
    render(<DashboardCards
      label="Areas"
      disconnectedText="Connect"
      cards={[card('Puzzles', { kind: 'failed' })]}
    />)

    expect(screen.getByText('Could not be loaded')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})
