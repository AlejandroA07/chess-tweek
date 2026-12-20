import { describe, expect, it } from 'vitest'
import { CASTLE_WITHIN_MOVES, cardLineEnd, drawByRule, insufficientMaterial, endsCardLine, endsOpeningReadiness, isCastling, nextCard, openingReadinessEnd, previousCard } from './guideCards'
import { createTree, type PlaythroughNode, type PlaythroughTree } from '../openings/playthroughTree'

/** A line of alternating owner and Stockfish moves from the start, the owner moving first. */
function line(sans: string[]): { tree: PlaythroughTree; last: PlaythroughNode } {
  const nodes: PlaythroughNode[] = [...createTree('start').nodes]
  sans.forEach((san, index) => {
    nodes.push({
      ...nodes[0], id: index + 1, parent: index, fen: `fen ${index + 1}`,
      move: { uci: 'a2a3', san, fen: `fen ${index + 1}` }, by: index % 2 === 0 ? 'owner' : 'other', children: [],
    })
  })
  return { tree: { nodes, current: nodes.length - 1 }, last: nodes[nodes.length - 1] }
}

describe('Opening Readiness end', () => {
  it('reads castling on either side, with or without check', () => {
    expect(['O-O', 'O-O-O', 'O-O+', 'O-O-O#'].every(isCastling)).toBe(true)
    expect(['Kg1', 'O-O-O-O', 'Nf3', 'o-o'].some(isCastling)).toBe(false)
  })

  it('ends on the owner\'s castling move and stays ended after it', () => {
    const { tree, last } = line(['Nf3', 'd5', 'g3', 'Nf6', 'Bg2', 'e6', 'O-O'])
    expect(openingReadinessEnd(tree, last)).toEqual({ kind: 'castled', moveNumber: 4 })
    expect(openingReadinessEnd(tree, tree.nodes[5])).toBeNull()
  })

  it('does not count Stockfish castling', () => {
    const { tree, last } = line(['Nf3', 'O-O'])
    expect(openingReadinessEnd(tree, last)).toBeNull()
  })

  it('ends after the owner\'s 10th move without castling, not before', () => {
    const moves = Array.from({ length: CASTLE_WITHIN_MOVES * 2 - 1 }, (_, index) => (index % 2 === 0 ? 'a3' : 'a6'))
    const { tree, last } = line(moves)
    expect(openingReadinessEnd(tree, last)).toEqual({ kind: 'not_castled' })
    expect(openingReadinessEnd(tree, tree.nodes[tree.nodes.length - 3])).toBeNull()
  })

  it('ends the later cards after their number of owner moves', () => {
    const { tree: fourth } = line(['a3', 'a6', 'b3', 'b6', 'c3', 'c6', 'd3'])
    expect(cardLineEnd('active-middlegame', fourth, fourth.nodes[7])).toBeNull()
    const { tree: fifth, last } = line(['a3', 'a6', 'b3', 'b6', 'c3', 'c6', 'd3', 'd6', 'e3'])
    expect(cardLineEnd('active-middlegame', fifth, last)).toEqual({ kind: 'moves_done', moves: 5 })
    expect(cardLineEnd('calculation-and-plans', fifth, last)).toBeNull()
    // Castling ends only Opening Readiness.
    const { tree: castled, last: castle } = line(['Nf3', 'd5', 'O-O'])
    expect(cardLineEnd('active-middlegame', castled, castle)).toBeNull()
    expect(endsCardLine('active-middlegame', 'O-O', 0)).toBe(false)
    expect(endsCardLine('active-middlegame', 'e4', 4)).toBe(true)
    expect(endsCardLine('calculation-and-plans', 'e4', 8)).toBe(false)
    expect(endsCardLine('calculation-and-plans', 'e4', 9)).toBe(true)
  })

  it('ends Conversion and Endgame only on a draw by the rules', () => {
    const rook = '8/8/4k3/8/8/8/8/R3K3 w - - 0 60'
    expect(drawByRule([rook])).toBeNull()
    // Too little material: kings alone, one minor piece, or bishops all on one colour.
    expect(insufficientMaterial('8/8/4k3/8/8/8/8/4K3 w - - 0 60')).toBe(true)
    expect(insufficientMaterial('8/8/4k3/8/8/8/8/2B1K3 w - - 0 60')).toBe(true)
    expect(insufficientMaterial('8/8/4k3/8/8/8/8/1N2K3 b - - 0 60')).toBe(true)
    // b8 and c1 are both dark squares; c8 is light.
    expect(insufficientMaterial('1b6/8/4k3/8/8/8/8/2B1K3 w - - 0 60')).toBe(true)
    expect(insufficientMaterial('2b5/8/4k3/8/8/8/8/2B1K3 w - - 0 60')).toBe(false)
    expect(insufficientMaterial('8/8/4k3/8/8/8/8/1NN1K3 w - - 0 60')).toBe(false)
    expect(insufficientMaterial('8/8/4k3/8/8/8/4P3/4K3 w - - 0 60')).toBe(false)
    expect(drawByRule(['8/8/4k3/8/8/8/8/4K3 w - - 0 60'])).toBe('insufficient_material')
    // 50 moves each: the halfmove clock reaches 100.
    expect(drawByRule(['8/8/4k3/8/8/8/8/R3K3 w - - 99 80'])).toBeNull()
    expect(drawByRule(['8/8/4k3/8/8/8/8/R3K3 w - - 100 80'])).toBe('fifty_moves')
    // The same position a third time, whatever the move counters say.
    const away = '8/8/3k4/8/8/8/8/R3K3 b - - 1 60'
    expect(drawByRule([rook, away, rook.replace(' 0 60', ' 4 62')])).toBeNull()
    expect(drawByRule([rook, away, rook.replace(' 0 60', ' 4 62'), away, rook.replace(' 0 60', ' 8 64')])).toBe('repetition')
    // The other side to move is another position.
    expect(drawByRule([rook, rook.replace(' w ', ' b '), rook])).toBeNull()
  })

  it('orders the cards so each continues the one before', () => {
    expect(previousCard('opening-readiness')).toBeNull()
    expect(previousCard('active-middlegame')?.key).toBe('opening-readiness')
    expect(nextCard('calculation-and-plans')?.key).toBe('conversion-and-endgame')
    expect(nextCard('conversion-and-endgame')).toBeNull()
  })

  it('knows before a move is added whether it ends the line', () => {
    expect(endsOpeningReadiness('O-O', 0)).toBe(true)
    expect(endsOpeningReadiness('e4', CASTLE_WITHIN_MOVES - 1)).toBe(true)
    expect(endsOpeningReadiness('e4', CASTLE_WITHIN_MOVES - 2)).toBe(false)
  })
})
