import { describe, expect, it } from 'vitest'
import { CASTLE_WITHIN_MOVES, endsOpeningReadiness, isCastling, openingReadinessEnd } from './guideCards'
import { createTree, type PlaythroughNode, type PlaythroughTree } from './playthroughTree'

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

  it('knows before a move is added whether it ends the line', () => {
    expect(endsOpeningReadiness('O-O', 0)).toBe(true)
    expect(endsOpeningReadiness('e4', CASTLE_WITHIN_MOVES - 1)).toBe(true)
    expect(endsOpeningReadiness('e4', CASTLE_WITHIN_MOVES - 2)).toBe(false)
  })
})
