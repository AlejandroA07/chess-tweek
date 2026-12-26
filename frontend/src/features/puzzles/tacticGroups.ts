import { isTacticFamilyKey, isTacticMateKey, sectionOf, type TacticFamilyKey, type TacticGroupKey } from './tacticPatternsApi'

/**
 * The groups inside a Tactic patterns family (docs/specs/pattern-families.md, decision 14), read from
 * their keys. The backend's fingerprint classes define the format: the moves before the pattern, joined
 * by `.` and ended by `_` (only in a group by exact moves), then the pattern itself, such as `n-kq`. A named
 * mate's pattern does not say which mate it is, only the pieces in it, such as `r-b`.
 */

const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

const MOVE = /^(?:(o)|([pnbrqk])(x?)(?:=([nbrq]))?)(c?)$/
const FORK = /^([pnbrqk])(x?)-([kqrbn]{2,8})(-m)?$/
const PIN = /^([brq])-([pnbrq])-([wh])$/
const SKEWER = /^([brq])-([pnbrqk])-([pnbrq])$/
const MATE = /^([pnbrqk])-(alone|[bknpqr]{1,6})$/
const DISCOVERED = /^([brq])-([pnbrqk])-([pnbrqk])-([acd])$/

/** A group in words; `moves` tells what comes before the pattern, and is null for a group by target. */
export type TacticGroupText = { name: string; moves: string | null }

/** The group's pattern in words, or null when the key is not a group of this family. */
export function tacticGroupText(family: TacticFamilyKey, key: TacticGroupKey): TacticGroupText | null {
  const end = key.indexOf('_')
  const pattern = isTacticMateKey(family) ? mateText(family, key.slice(end + 1)) : patternText(key.slice(end + 1))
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
    case 'mate': return moves === '' ? 'The first move is the mate.' : `Before the mate: ${moves}.`
  }
}

/** The piece that mates and the kinds of piece that help it. */
function mateText(family: TacticFamilyKey, pattern: string): { family: TacticFamilyKey; name: string } | null {
  const mate = MATE.exec(pattern)
  if (mate === null) return null
  const [, mating, helpers] = mate
  return { family, name: `${capital(piece(mating))} mates ${helpers === 'alone' ? 'alone' : `with ${targetsText(helpers)}`}` }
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
