// "Show me why": what follows the move that was played, then what follows the best move, as positions to
// play on a board (docs/specs/game-test-mode.md, "Show me why"). Only the stored analysis is read:
// its two lines, their scores, and the tactics the server proved. Nothing is calculated or guessed.
import type { BarEvaluation } from '../../shared/chess/EvaluationBar'
import { pieceAt } from '../../shared/chess/boardPosition'
import type { GameReview, JudgedMove, Tactic, TacticTheme } from './reviewData'
import { lineEvaluation, resolveLine, type ResolvedLine } from './reviewLines'
import { moveLabel } from './reviewText'

export type WhyFrame = {
  part: 'played' | 'best'
  fen: string
  highlight: string | null
  arrow: string | null
  /** From the piece that makes the threat to what it attacks. */
  pointers: string[]
  spots: string[]
  caption: string
  /** The name of the idea, at the position that shows it. */
  idea: string | null
  evaluation: BarEvaluation
}

export type WhyStory = {
  frames: WhyFrame[]
  /** Where to read about the idea, or null when the analysis named none. */
  readMore: { name: string; url: string } | null
}

/** A line shows at least this many moves, and this many after its idea, so that the gain is seen. */
const SHOWN_MOVES = 4
const AFTER_IDEA = 2
const MOST_MOVES = 12

const WIKIPEDIA = 'https://en.wikipedia.org/wiki/'
const PAGES: Record<TacticTheme, [name: string, page: string]> = {
  allowed_mate: ['checkmate', 'Checkmate'],
  missed_mate: ['checkmate', 'Checkmate'],
  back_rank: ['the back-rank mate', 'Back-rank_checkmate'],
  hanging_piece: ['undefended pieces', 'Glossary_of_chess'],
  fork: ['forks', 'Fork_(chess)'],
  discovered_check: ['discovered checks', 'Discovered_attack'],
  discovered_attack: ['discovered attacks', 'Discovered_attack'],
  pin: ['pins', 'Pin_(chess)'],
  skewer: ['skewers', 'Skewer_(chess)'],
  removing_defender: ['removing the defender', 'Undermining_(chess)'],
  trapped_piece: ['trapped pieces', 'Glossary_of_chess'],
  deflection: ['deflection', 'Deflection_(chess)'],
  in_between_move: ['in-between moves', 'Zwischenzug'],
  general_tactics: ['chess tactics', 'Chess_tactic'],
}

/** Tactics whose piece attacks its targets along the board, so an arrow to each is true. */
const ATTACKS: readonly TacticTheme[] = ['fork', 'pin', 'skewer', 'discovered_check', 'discovered_attack']

/**
 * The two lines of a judged move, or null when the analysis kept no best line. `subject` is who made
 * the move, such as "You" or "White".
 */
export function whyStory(finding: JudgedMove, plies: GameReview['plies'], subject: string): WhyStory | null {
  const best = resolveLine({ ply: finding.ply, source: 'best', step: 0 }, finding, plies)
  const after = plies[finding.ply - 1]?.fen
  if (best === null || best.moves.length === 0 || after === undefined) return null
  const reply = resolveLine({ ply: finding.ply, source: 'reply', step: 0 }, finding, plies)
  const allowed = mainTactic(finding, 'allowed')
  const missed = mainTactic(finding, 'missed')
  const none = allowed === null && missed === null
  const before = lineEvaluation(best)
  const played = moveLabel(finding.ply, finding.san)
  const better = moveLabel(finding.ply, best.line.pvSan[0])
  const still = { pointers: [], spots: [], idea: null }

  const frames: WhyFrame[] = [
    { ...still, part: 'played', fen: finding.fenBefore, highlight: null, arrow: finding.uci, evaluation: before, caption: `${subject} played ${played}.` },
    ...lineFrames('played', reply, allowed, {
      fen: after, highlight: finding.uci, evaluation: reply === null ? ended(finding) : lineEvaluation(reply),
      caption: finding.afterTerminal === 'stalemate' ? `After ${played} the game is drawn by stalemate.` : `After ${played}:`,
    }),
    ...lineFrames('best', best, missed, {
      fen: best.fens[0], highlight: null, arrow: best.moves[0], evaluation: before, caption: `Best was ${better}.`,
    }),
  ]
  if (none) {
    const last = frames[frames.length - 1]
    last.caption += ' The analysis found no tactic here: compare where the two lines lead.'
  }
  const named = missed ?? allowed
  const page = named === null ? null : PAGES[named.theme]
  return { frames, readMore: page === null ? null : { name: page[0], url: WIKIPEDIA + page[1] } }
}

/** The tactic that says most: the back-rank mate over the mate, and otherwise the first proven. */
function mainTactic(finding: JudgedMove, kind: Tactic['kind']): Tactic | null {
  const tactics = finding.tactics.filter((tactic) => tactic.kind === kind)
  return tactics.find((tactic) => tactic.theme === 'back_rank') ?? tactics[0] ?? null
}

/** A line from its first position, up to its idea and what comes of it. */
function lineFrames(
  part: WhyFrame['part'],
  line: ResolvedLine | null,
  tactic: Tactic | null,
  first: Pick<WhyFrame, 'fen' | 'highlight' | 'evaluation' | 'caption'> & { arrow?: string },
): WhyFrame[] {
  const start: WhyFrame = { arrow: null, pointers: [], spots: [], idea: null, ...first, part }
  if (line === null) return [start]
  const mate = tactic !== null && ['allowed_mate', 'missed_mate', 'back_rank'].includes(tactic.theme)
  const available = line.moves.length
  // The step at which the idea stands on the board: 0 is before the line's first move.
  const idea = tactic === null ? null : mate ? available : ideaStep(tactic, line)
  const wanted = mate ? available : Math.max(SHOWN_MOVES, (idea ?? 0) + AFTER_IDEA)
  const length = Math.min(available, wanted, MOST_MOVES)
  const frames = [start, ...line.moves.slice(0, length).map((move, index): WhyFrame => ({
    ...start,
    fen: line.fens[index + 1],
    highlight: move,
    arrow: null,
    caption: `${moveLabel(line.firstPly + index, line.line.pvSan[index])}.`,
  }))]
  if (tactic !== null && idea !== null && idea <= length) {
    const { fen } = frames[idea]
    frames[idea] = { ...frames[idea], ...ideaMarks(tactic, fen) }
  }
  return frames
}

function ideaStep(tactic: Tactic, line: ResolvedLine): number | null {
  if (tactic.lineIndex !== null && tactic.lineIndex !== undefined) return tactic.lineIndex + 1
  // The undefended piece stands there before it is taken.
  if (tactic.theme === 'hanging_piece') return 0
  if (tactic.theme === 'fork') {
    const forked = line.moves.findIndex((move) => move.slice(2, 4) === tactic.square)
    return forked < 0 ? null : forked + 1
  }
  return tactic.theme === 'general_tactics' ? 0 : null
}

function ideaMarks(tactic: Tactic, fen: string): Pick<WhyFrame, 'idea' | 'pointers' | 'spots'> {
  const { square, targets } = tactic
  return {
    idea: ideaText(tactic, targets.map((target) => pieceAt(fen, target)?.piece ?? target)),
    pointers: square !== null && ATTACKS.includes(tactic.theme) ? targets.map((target) => `${square}${target}`) : [],
    spots: square === null ? targets : [square, ...targets],
  }
}

function ideaText(tactic: Tactic, targets: string[]) {
  const piece = tactic.piece ?? 'piece'
  const to = targets.length === 0 ? '' : `: ${new Intl.ListFormat('en-GB').format(targets)}`
  switch (tactic.theme) {
    case 'allowed_mate':
    case 'missed_mate':
      return 'Forced checkmate'
    case 'back_rank':
      return 'Back-rank mate'
    case 'hanging_piece':
      return `Undefended ${piece}`
    case 'fork':
      return `Fork${to}`
    case 'discovered_check':
      return 'Discovered check'
    case 'discovered_attack':
      return `Discovered attack${to}`
    case 'pin':
      return targets.length < 2 ? 'Pin' : `Pin: ${targets[0]} in front of ${targets[1]}`
    case 'skewer':
      return targets.length < 2 ? 'Skewer' : `Skewer: ${targets[0]}, then ${targets[1]}`
    case 'removing_defender':
      return `Removing the defender${to}`
    case 'trapped_piece':
      return `Trapped ${piece}`
    case 'deflection':
      return `Deflection: the ${piece} is drawn away`
    case 'in_between_move':
      return 'In-between move'
    case 'general_tactics':
      return 'This line wins material'
  }
}

/** The bar once the move itself ended the game, from the mover's expected score. */
function ended(finding: JudgedMove): BarEvaluation {
  const white = finding.ply % 2 === 1
  return { whiteExpected: white ? finding.expectedAfter : 2_000 - finding.expectedAfter, whiteCp: null, whiteMate: null }
}
