import { isTacticFamilyKey, isTacticThemeKey, sectionOf, type TacticFamilyKey, type TacticGroupKey, type TacticThemeKey } from './tacticPatternsApi'

/**
 * The groups inside a Tactic patterns family (docs/specs/pattern-families.md, decision 14), read from
 * their keys. The backend's fingerprint classes define the format: the moves before the pattern, joined
 * by `.` and ended by `_` (only in a group by exact moves), then the pattern itself, such as `n-kq`. A family
 * that is a whole theme has patterns that name only the pieces in it, such as `r-b` in a named mate.
 */

const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

const MOVE = /^(?:(o)|([pnbrqk])(x?)(?:=([nbrq]))?)(c?)$/
const FORK = /^([pnbrqk])(x?)-([kqrbn]{2,8})(-m)?$/
const PIN = /^([brq])-([pnbrq])-([wh])$/
const SKEWER = /^([brq])-([pnbrqk])-([pnbrq])$/
const MATE = /^([pnbrqk])-(alone|[bknpqr]{1,6})$/
const ADVANCED_PAWN = /^p(x?)-(step|[nbrq])$/
const PAIR = /^([pnbrqk])-([pnbrq])$/
const LURE = /^([pnbrq])-([rqk])$/
const DEFENSIVE = /^([pnbrqk])-(check|quiet)$/
const DEFLECTION = /^([pnbrqk])-([pnbrqk])-(promotion|[pnbrq])$/
const INTERFERENCE = /^((?:own-)?)([pnbrqk])-([brq])-([pnbrq])$/
const INTERMEZZO = /^([pnbrqk])([cx]?)-([pnbrq])$/
const DEFENDER = /^([pnbrqk])-([pnbrq])-(mate|[pnbrq])$/
const SACRIFICE = /^([pnbrq])-(mate|other)$/
const ATTACK = /^([bknpqr]{1,6})-(mate|other)$/
const DISCOVERED = /^([brq])-([pnbrqk])-([pnbrqk])-([acd])$/

/** A group in words; `moves` tells what comes before the pattern, and is null for a group by target. */
export type TacticGroupText = { name: string; moves: string | null }

/** The group's pattern in words, or null when the key is not a group of this family. */
export function tacticGroupText(family: TacticFamilyKey, key: TacticGroupKey): TacticGroupText | null {
  const end = key.indexOf('_')
  const pattern = isTacticThemeKey(family) ? themeText(family, key.slice(end + 1)) : patternText(key.slice(end + 1))
  if (pattern === null || pattern.family !== family) return null
  if (end < 0) return { name: pattern.name, moves: null }
  const moves = end === 0 ? [] : key.slice(0, end).split('.').map(moveText)
  if (moves.includes(null)) return null
  return { name: pattern.name, moves: movesText(family, moves.join(', ')) }
}

/** A fork's moves come before it; the other patterns' moves include the one that makes the pattern. */
function movesText(family: TacticFamilyKey, moves: string) {
  switch (sectionOf(family)) {
    case 'fork': return moves === '' ? 'The first move is the fork.' : `Before the fork: ${moves}.`
    case 'pin': return `Up to the pin: ${moves}.`
    case 'skewer': return `Up to the skewer: ${moves}.`
    case 'discoveredAttack': return `Up to the open line: ${moves}.`
    case 'motif':
    case 'advanced': return motifMovesText(family, moves)
    case 'mate': return moves === '' ? 'The first move is the mate.' : `Before the mate: ${moves}.`
  }
}

/** The moves of a motif or an advanced theme: the whole solution when the pattern is its first move or all of it. */
function motifMovesText(family: TacticFamilyKey, moves: string) {
  switch (family) {
    case 'hanging-piece':
    case 'exposed-king':
    case 'kingside-attack':
    case 'queenside-attack':
    case 'zugzwang': return `The solution: ${moves}.`
    case 'sacrifice': return `Up to the sacrifice: ${moves}.`
    default: return moves === '' ? 'It starts with the first move.' : `Before it: ${moves}.`
  }
}

/** The pieces in a family that is a whole theme. */
function themeText(family: TacticThemeKey, pattern: string): { family: TacticFamilyKey; name: string } | null {
  const name = themeName(family, pattern)
  return name === null ? null : { family, name }
}

function themeName(family: TacticThemeKey, pattern: string): string | null {
  switch (family) {
    case 'advanced-pawn': return advancedPawnName(pattern)
    case 'attacking-f-pawn': return pairName(pattern, (taking, taken) => `${taking} takes the ${taken} on f2 or f7`)
    case 'capturing-defender': return defenderName(pattern)
    case 'double-check': return pairName(pattern, (moved, other) => `${moved} and ${other} give double check`)
    case 'hanging-piece': return pairName(pattern, (taking, taken) => `${taking} takes the hanging ${taken}`)
    case 'trapped-piece': return pairName(pattern, (moved, trapped) => `${moved} traps the ${trapped}`)
    case 'sacrifice': return endName(pattern, SACRIFICE, (given) => `${capital(piece(given))} sacrifice`)
    case 'exposed-king':
    case 'kingside-attack':
    case 'queenside-attack': return endName(pattern, ATTACK, (movers) => `Attack with ${targetsText(movers)}`)
    case 'attraction': return pairName(pattern, (offered, lured) => `${offered} lures the ${lured}`, LURE)
    case 'clearance': return pairName(pattern, (away, next) => `${away} clears the way for the ${next}`)
    case 'collinear-move': return pairName(pattern, (moved, facing) => `${moved} stays in line with the ${facing}`)
    case 'defensive-move': return defensiveName(pattern)
    case 'deflection': return deflectionName(pattern)
    case 'discovered-check': return pairName(pattern, (moved, checking) => `${moved} moves and the ${checking} checks`)
    case 'interference': return interferenceName(pattern)
    case 'intermezzo': return intermezzoName(pattern)
    case 'quiet-move': return endName(pattern, SACRIFICE, (moved) => `Quiet ${piece(moved)} move`)
    case 'x-ray-attack': return pairName(pattern, (attacking, through) => `${attacking} attacks through the ${through}`)
    case 'zugzwang': return endName(pattern, ATTACK, (movers) => `Zugzwang with ${targetsText(movers)}`)
    default: return mateName(pattern)
  }
}

function pairName(pattern: string, text: (first: string, second: string) => string, form = PAIR) {
  const pair = form.exec(pattern)
  return pair === null ? null : text(capital(piece(pair[1])), piece(pair[2]))
}

/** A pattern that ends by saying whether the solution mates. */
function endName(pattern: string, form: RegExp, text: (pieces: string) => string) {
  const parts = form.exec(pattern)
  return parts === null ? null : `${text(parts[1])}, ${parts[2] === 'mate' ? 'then mate' : 'without mate'}`
}

function advancedPawnName(pattern: string) {
  const pawn = ADVANCED_PAWN.exec(pattern)
  if (pawn === null) return null
  const takes = pawn[1] === '' ? 'Pawn ' : 'Pawn takes and '
  return pawn[2] === 'step' ? `${takes}reaches the seventh rank` : `${takes}promotes to a ${piece(pawn[2])}`
}

function defenderName(pattern: string) {
  const parts = DEFENDER.exec(pattern)
  if (parts === null) return null
  const guards = parts[3] === 'mate' ? 'stops mate' : `guards the ${piece(parts[3])}`
  return `${capital(piece(parts[1]))} takes the ${piece(parts[2])} that ${guards}`
}

function defensiveName(pattern: string) {
  const parts = DEFENSIVE.exec(pattern)
  if (parts === null) return null
  return `${capital(piece(parts[1]))} ${parts[2] === 'check' ? 'answers a check' : 'makes a quiet last move'}`
}

function deflectionName(pattern: string) {
  const parts = DEFLECTION.exec(pattern)
  if (parts === null) return null
  const pulls = `${capital(piece(parts[1]))} pulls the ${piece(parts[2])} away`
  return parts[3] === 'promotion' ? `${pulls}, then a pawn promotes` : `${pulls} from the ${piece(parts[3])}`
}

function interferenceName(pattern: string) {
  const parts = INTERFERENCE.exec(pattern)
  if (parts === null) return null
  const blocking = parts[1] === '' ? capital(piece(parts[2])) : `The opponent’s ${piece(parts[2])}`
  return `${blocking} blocks the ${piece(parts[3])} that guards the ${piece(parts[4])}`
}

function intermezzoName(pattern: string) {
  const parts = INTERMEZZO.exec(pattern)
  if (parts === null) return null
  const first = { c: 'checks', x: 'takes', '': 'moves' }[parts[2]]
  return `${capital(piece(parts[1]))} ${first} first, then the ${piece(parts[3])} is taken`
}

/** The piece that mates and the kinds of piece that help it. */
function mateName(pattern: string) {
  const mate = MATE.exec(pattern)
  if (mate === null) return null
  const [, mating, helpers] = mate
  return `${capital(piece(mating))} mates ${helpers === 'alone' ? 'alone' : `with ${targetsText(helpers)}`}`
}

function patternText(pattern: string): { family: TacticFamilyKey; name: string } | null {
  const fork = FORK.exec(pattern)
  if (fork !== null) {
    const [, forker, takes, targets, mates] = fork
    const name = `${capital(piece(forker))} ${takes === '' ? 'forks' : 'takes and forks'} ${targetsText(targets)}`
    return named(piece(forker), mates === undefined ? name : `${name}, then mates`)
  }
  const pin = PIN.exec(pattern)
  if (pin !== null) {
    const does = pin[3] === 'w' ? 'wins' : 'holds'
    return named(`${piece(pin[1])}-${does}`, `${capital(piece(pin[1]))} pins the ${piece(pin[2])} and ${does} it`)
  }
  const skewer = SKEWER.exec(pattern)
  if (skewer !== null) {
    return named(`${piece(skewer[1])}-${skewer[2] === 'k' ? 'king' : 'piece'}`,
      `${capital(piece(skewer[1]))} skewers the ${piece(skewer[2])} and wins the ${piece(skewer[3])}`)
  }
  const discovered = DISCOVERED.exec(pattern)
  if (discovered === null) return null
  const [behind, mover, target] = discovered.slice(1, 4).map(piece)
  switch (discovered[4]) {
    case 'a': return named(`${behind}-attack`, `${capital(mover)} opens the ${behind}’s line to the ${target}`)
    case 'c': return named(`${behind}-check`, `${capital(mover)} uncovers a check from the ${behind}`)
    default: return named(`${behind}-check`, `${capital(mover)} and ${behind} give double check`)
  }
}

function named(family: string, name: string) {
  return isTacticFamilyKey(family) ? { family, name } : null
}

/** One move before the pattern, such as "queen takes with check", or null when it is not one. */
function moveText(move: string): string | null {
  const parts = MOVE.exec(move)
  if (parts === null) return null
  const [, castles, letter, takes, promotion, check] = parts
  const withCheck = check === '' ? '' : ' with check'
  if (castles !== undefined) return `king castles${withCheck}`
  if (promotion !== undefined) {
    return `${piece(letter)} ${takes === '' ? '' : 'takes and '}promotes to a ${piece(promotion)}${withCheck}`
  }
  if (takes !== '') return `${piece(letter)} takes${withCheck}`
  return `${piece(letter)} ${check === '' ? 'moves' : 'checks'}`
}

/** The forked pieces, such as "king and queen" or "king and two rooks". */
function targetsText(letters: string) {
  const counts = new Map<string, number>()
  for (const letter of letters) counts.set(piece(letter), (counts.get(piece(letter)) ?? 0) + 1)
  const words = [...counts].map(([name, count]) => {
    if (count === 1) return name
    return `${count === 2 ? 'two' : count === 3 ? 'three' : String(count)} ${name}s`
  })
  return new Intl.ListFormat('en-GB').format(words)
}

/** The piece of a letter that one of the patterns above has already checked. */
function piece(letter: string): string {
  return PIECES[letter as keyof typeof PIECES]
}

function capital(text: string) {
  return text[0].toUpperCase() + text.slice(1)
}
