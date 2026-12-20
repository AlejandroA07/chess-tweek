import { describe, expect, it } from 'vitest'
import type { MoveJudgement, PlayedMove } from './openingExplorer'
import { addOwnerMove, addReply, childByMove, createTree, currentNode, goTo, otherMoves, savedLine, shownLine, treeFromLine } from './playthroughTree'

const START = 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2'
const NF6 = { uci: 'g8f6', san: 'Nf6', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3' }
const E3 = { uci: 'e2e3', san: 'e3', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3' }
const C5 = { uci: 'c7c5', san: 'c5', fen: 'rnbqkbnr/pp2pppp/8/2pp4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3' }
const DXC5 = { uci: 'd4c5', san: 'dxc5', fen: 'rnbqkbnr/pp2pppp/8/2Pp4/5B2/8/PPP1PPPP/RN1QKBNR b KQkq - 0 3' }

function judgement(extra: Partial<MoveJudgement> = {}): MoveJudgement {
  return {
    playedBest: true, label: 'none', mateEvent: 'none', lossPercentagePoints: 0,
    whiteExpectedBefore: 1000, whiteExpectedAfter: 1000,
    scoreBefore: { centipawns: 20, mate: null }, bestLine: [NF6],
    scoreAfter: { centipawns: 20, mate: null }, answerLine: [E3], ending: 'none',
    review: {
      ply: 4, san: 'Nf6', uci: 'g8f6', fenBefore: START, phase: 'opening', pass: 'quick', label: 'none', mateEvent: 'none',
      playedBest: true, bestMove: 'g8f6', bestMoveSan: 'Nf6', expectedBefore: 1000, expectedAfter: 1000, loss: 0,
      afterTerminal: 'none', before: [], after: [], tactics: [], positional: null, onlyMove: null,
    },
    ...extra,
  }
}

function played(move: typeof NF6, reply: typeof E3, extra: Partial<MoveJudgement> = {}, theory = true): PlayedMove {
  return {
    move, judgement: judgement(extra), reply: { ...reply, source: theory ? 'masters' : 'stockfish', games: theory ? 40 : null, ending: 'none', evaluation: null },
    theory, lichessFailed: false,
  }
}

describe('playthrough tree', () => {
  it('moves on to the reply after Stockfish\'s choice', () => {
    const tree = addOwnerMove(createTree(START), 0, played(NF6, E3))

    expect(currentNode(tree).move?.san).toBe('e3')
    expect(currentNode(tree).by).toBe('other')
    expect(currentNode(tree).reply).toEqual({ source: 'masters', games: 40, ending: 'none', evaluation: null })
    expect(shownLine(tree).map((node) => node.move?.san ?? 'start')).toEqual(['start', 'Nf6', 'e3'])
  })

  it('stays on a move that was not Stockfish\'s choice, and keeps a move that ended the game', () => {
    const paused = addOwnerMove(createTree(START), 0, played(C5, DXC5, { playedBest: false, label: 'mistake' }, false))
    expect(currentNode(paused).move?.san).toBe('c5')
    expect(currentNode(paused).theory).toBe(true)
    // The reply is already known, so "Keep my move" moves on to it.
    expect(shownLine(paused).map((node) => node.move?.san ?? 'start')).toEqual(['start', 'c5', 'dxc5'])
    expect(paused.nodes[2].theory).toBe(false)

    const mate: PlayedMove = { move: NF6, judgement: judgement({ ending: 'checkmate', scoreAfter: null, answerLine: [] }), reply: null, theory: true, lichessFailed: false }
    const ended = addOwnerMove(createTree(START), 0, mate)
    expect(currentNode(ended).move?.san).toBe('Nf6')
    expect(currentNode(ended).children).toEqual([])
  })

  it('keeps a branch when an earlier position gets a new move', () => {
    let tree = addOwnerMove(createTree(START), 0, played(NF6, E3))
    tree = goTo(tree, 0)
    expect(shownLine(tree).map((node) => node.move?.san ?? 'start')).toEqual(['start', 'Nf6', 'e3'])
    expect(childByMove(tree, 0, 'g8f6')?.move?.san).toBe('Nf6')
    expect(childByMove(tree, 0, 'c7c5')).toBeNull()

    tree = addOwnerMove(tree, 0, played(C5, DXC5, {}, false))
    expect(shownLine(tree).map((node) => node.move?.san ?? 'start')).toEqual(['start', 'c5', 'dxc5'])

    tree = goTo(tree, 0)
    expect(otherMoves(tree).map((node) => node.move?.san)).toEqual(['Nf6'])
    // Showing the old branch makes it the shown line again.
    tree = goTo(tree, 2)
    expect(shownLine(tree).map((node) => node.move?.san ?? 'start')).toEqual(['start', 'Nf6', 'e3'])
    expect(tree.nodes[0].next).toBe(1)
  })

  it('adds the other side\'s first move', () => {
    const tree = addReply(createTree(NF6.fen), 0, { reply: { ...E3, source: 'stockfish', games: null, ending: 'none', evaluation: null }, theory: false, lichessFailed: true })

    expect(currentNode(tree).move?.san).toBe('e3')
    expect(currentNode(tree).theory).toBe(false)
    expect(currentNode(tree).lichessFailed).toBe(true)
  })

  it('saves the shown line through its end and restores it as one line', () => {
    let tree = addOwnerMove(createTree(START), 0, played(NF6, E3))
    tree = goTo(tree, 0)
    tree = addOwnerMove(tree, 0, played(C5, DXC5, { playedBest: false, label: 'mistake' }, false))
    // Shown from the start, the saved line still runs to the end of the shown branch.
    tree = goTo(tree, 0)

    const line = savedLine(tree)
    expect(line.map((item) => `${item.by} ${item.move.san}`)).toEqual(['owner c5', 'other dxc5'])
    expect(line[0].by === 'owner' && line[0].judgement.label).toBe('mistake')
    expect(line[1].by === 'other' && line[1].reply).toMatchObject({ uci: 'd4c5', source: 'stockfish', games: null })

    const restored = treeFromLine(START, line)
    expect(currentNode(restored).move?.san).toBe('dxc5')
    expect(shownLine(restored).map((node) => node.move?.san ?? 'start')).toEqual(['start', 'c5', 'dxc5'])
    expect(restored.nodes[1].judgement?.label).toBe('mistake')
    expect(restored.nodes[2].theory).toBe(false)
    expect(savedLine(restored)).toEqual(line)
  })
})
