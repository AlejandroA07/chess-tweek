import type { MoveJudgement, PlayedMove, PlayedReply, PlaythroughReply, SavedLineMove, StudyMove } from './openingExplorer'

/**
 * One position of a playthrough. The root has no move. An owner move carries Stockfish's
 * judgement; a reply carries where it came from. {@code theory} says whether the line is still in
 * Masters theory after this position, and {@code next} is the child last shown, so Forward and the
 * shown line follow the branch the owner was in.
 */
export type PlaythroughNode = {
  id: number
  parent: number | null
  fen: string
  move: StudyMove | null
  by: 'owner' | 'other' | null
  judgement: MoveJudgement | null
  reply: Pick<PlaythroughReply, 'source' | 'games' | 'ending' | 'evaluation'> | null
  theory: boolean
  lichessFailed: boolean
  children: number[]
  next: number | null
}

export type PlaythroughTree = { nodes: PlaythroughNode[]; current: number }

export function createTree(fen: string): PlaythroughTree {
  return {
    nodes: [{
      id: 0, parent: null, fen, move: null, by: null, judgement: null, reply: null,
      theory: true, lichessFailed: false, children: [], next: null,
    }],
    current: 0,
  }
}

export function currentNode(tree: PlaythroughTree): PlaythroughNode {
  return tree.nodes[tree.current]
}

/** The child of {@code parent} reached by {@code uci}, if it was played before. */
export function childByMove(tree: PlaythroughTree, parent: number, uci: string): PlaythroughNode | null {
  return tree.nodes[parent].children.map((id) => tree.nodes[id]).find((node) => node.move?.uci === uci) ?? null
}

/**
 * Adds the owner's judged move from {@code parent} and the other side's reply. The board stays on
 * the owner's move when it was not Stockfish's choice, so the owner can take it back or keep it;
 * otherwise it moves on to the reply (or stays on a move that ended the game).
 */
export function addOwnerMove(tree: PlaythroughTree, parent: number, played: PlayedMove): PlaythroughTree {
  const nodes = tree.nodes.map((node) => ({ ...node, children: [...node.children] }))
  const ownerId = nodes.length
  nodes.push({
    id: ownerId, parent, fen: played.move.fen, move: played.move, by: 'owner', judgement: played.judgement,
    reply: null, theory: nodes[parent].theory, lichessFailed: false, children: [], next: null,
  })
  link(nodes, parent, ownerId)
  let replyId: number | null = null
  if (played.reply !== null) {
    replyId = nodes.length
    nodes.push(replyNode(replyId, ownerId, played.reply, played.theory, played.lichessFailed))
    link(nodes, ownerId, replyId)
  }
  const pause = !played.judgement.playedBest || replyId === null
  return { nodes, current: pause ? ownerId : replyId ?? ownerId }
}

/** Adds the other side's move from {@code parent}, for a start with the other side to move. */
export function addReply(tree: PlaythroughTree, parent: number, played: PlayedReply): PlaythroughTree {
  const nodes = tree.nodes.map((node) => ({ ...node, children: [...node.children] }))
  const id = nodes.length
  nodes.push(replyNode(id, parent, played.reply, played.theory, played.lichessFailed))
  link(nodes, parent, id)
  return { nodes, current: id }
}

/** Shows {@code id}, making the branch through it the shown line. */
export function goTo(tree: PlaythroughTree, id: number): PlaythroughTree {
  const nodes = tree.nodes.map((node) => ({ ...node }))
  let child = id
  let parent = nodes[id].parent
  while (parent !== null) {
    nodes[parent].next = child
    child = parent
    parent = nodes[parent].parent
  }
  return { nodes, current: id }
}

/**
 * The shown line: from the root through the current position, then on along the branch last
 * shown from it. Index 0 is the root.
 */
export function shownLine(tree: PlaythroughTree): PlaythroughNode[] {
  const path: PlaythroughNode[] = []
  for (let node: PlaythroughNode | null = currentNode(tree); node !== null;
    node = node.parent === null ? null : tree.nodes[node.parent]) {
    path.unshift(node)
  }
  for (let node = currentNode(tree); node.next !== null;) {
    node = tree.nodes[node.next]
    path.push(node)
  }
  return path
}

/** The moves played from the current position other than the one the shown line continues with. */
export function otherMoves(tree: PlaythroughTree): PlaythroughNode[] {
  const node = currentNode(tree)
  return node.children.filter((id) => id !== node.next).map((id) => tree.nodes[id])
}

/** The shown line as it is saved: every move from the start through the end of the shown branch. */
export function savedLine(tree: PlaythroughTree): SavedLineMove[] {
  return shownLine(tree).slice(1).flatMap((node): SavedLineMove[] => {
    if (node.move === null) return []
    if (node.by === 'owner' && node.judgement !== null) {
      return [{ move: node.move, by: 'owner', judgement: node.judgement, theory: node.theory, lichessFailed: node.lichessFailed }]
    }
    if (node.by === 'other' && node.reply !== null) {
      return [{ move: node.move, by: 'other', reply: { ...node.move, ...node.reply }, theory: node.theory, lichessFailed: node.lichessFailed }]
    }
    return []
  })
}

/** A tree holding one saved line, shown at its last move. */
export function treeFromLine(startFen: string, moves: readonly SavedLineMove[]): PlaythroughTree {
  const nodes = createTree(startFen).nodes.map((node) => ({ ...node, children: [...node.children] }))
  for (const item of moves) {
    const id = nodes.length
    const parent = id - 1
    nodes.push(item.by === 'owner'
      ? {
        id, parent, fen: item.move.fen, move: item.move, by: 'owner', judgement: item.judgement, reply: null,
        theory: item.theory, lichessFailed: item.lichessFailed, children: [], next: null,
      }
      : replyNode(id, parent, item.reply, item.theory, item.lichessFailed))
    link(nodes, parent, id)
  }
  return { nodes, current: nodes.length - 1 }
}

function replyNode(
  id: number, parent: number, reply: PlaythroughReply, theory: boolean, lichessFailed: boolean,
): PlaythroughNode {
  return {
    id, parent, fen: reply.fen, move: { uci: reply.uci, san: reply.san, fen: reply.fen }, by: 'other',
    judgement: null, reply: { source: reply.source, games: reply.games, ending: reply.ending, evaluation: reply.evaluation },
    theory, lichessFailed,
    children: [], next: null,
  }
}

function link(nodes: PlaythroughNode[], parent: number, child: number) {
  nodes[parent].children.push(child)
  nodes[parent].next = child
}
