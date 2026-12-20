import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '../../test/render'
import { AdminGames } from './AdminGames'

describe('AdminGames', () => {
  it('offers both sites while Lichess is connected', () => {
    render(<AdminGames lichessUsername="ChessOwner" onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Get Lichess Games' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Get Chess.com Games' })).toBeInTheDocument()
    expect(screen.queryByText(/Needs Lichess/)).not.toBeInTheDocument()
  })

  it('keeps Chess.com and says what Lichess needs without the connection', () => {
    render(<AdminGames lichessUsername={null} onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Get games' })).toBeInTheDocument()
    expect(screen.getByText('Getting Lichess games needs Lichess. Connect it above.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Get Lichess Games' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Get Chess.com Games' })).toBeInTheDocument()
  })
})
