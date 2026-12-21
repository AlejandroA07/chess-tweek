import { describe, expect, it } from 'vitest'
import { screen, renderWithRouter } from '../../test/render'
import { NeedsPiece } from './NeedsPiece'

describe('NeedsPiece', () => {
  it('names the piece and links to Settings', () => {
    const { container } = renderWithRouter(<NeedsPiece piece="lichess" />)
    expect(container).toHaveTextContent('Needs Lichess. Connect it in Settings.')
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '#/settings')
  })

  it('says how each piece is set up', () => {
    const lines = (['chesscom', 'stockfish', 'puzzles'] as const).map((piece) => {
      const { container, unmount } = renderWithRouter(<NeedsPiece piece={piece} />)
      const text = container.textContent
      unmount()
      return text
    })
    expect(lines).toEqual([
      'Needs Chess.com. Add your username in Settings.',
      'Needs Stockfish. Set it up in Settings.',
      'Needs the Puzzle download. Download it in Settings.',
    ])
  })

  it('names the part that needs the piece when the rest still works', () => {
    const { container } = renderWithRouter(<NeedsPiece piece="lichess" feature="Getting Lichess games" />)
    expect(container).toHaveTextContent('Getting Lichess games needs Lichess. Connect it in Settings.')
  })

  it('points above instead of linking when it is on Settings', () => {
    const { container } = renderWithRouter(<NeedsPiece piece="lichess" onSettings />)
    expect(container).toHaveTextContent('Needs Lichess. Connect it above.')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
