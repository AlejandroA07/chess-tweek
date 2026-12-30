// What each tactic family is called and says about itself (docs/specs/pattern-families.md): forks by the
// forking piece, pins by the pinning piece and what the pin does, skewers by the skewering piece and
// what it goes through, discovered attacks by the piece behind and whether it gives check, and one
// family for each other motif, advanced theme and named mate.
import { themeDescription } from './puzzleThemes'
import { tacticGroupText } from './tacticGroups'
import { familyTheme, isTacticThemeKey, type TacticFamilyKey, type TacticSet, type TacticThemeKey } from './tacticPatternsApi'

/** Each family's name, and its sentence. */
const PIECE_FAMILIES: Record<Exclude<TacticFamilyKey, TacticThemeKey>, { name: string; about: string }> = {
  knight: { name: 'Knight forks', about: 'Every fork by a knight, whatever it hits and whatever comes before it.' },
  queen: { name: 'Queen forks', about: 'Every fork by a queen, whatever it hits and whatever comes before it.' },
  rook: { name: 'Rook forks', about: 'Every fork by a rook, whatever it hits and whatever comes before it.' },
  bishop: { name: 'Bishop forks', about: 'Every fork by a bishop, whatever it hits and whatever comes before it.' },
  pawn: { name: 'Pawn forks', about: 'Every fork by a pawn, whatever it hits and whatever comes before it.' },
  king: { name: 'King forks', about: 'Every fork by the king, whatever it hits and whatever comes before it.' },
  'rook-wins': { name: 'Rook pins that win the piece', about: 'Every pin by a rook that wins the pinned piece, which cannot get away.' },
  'rook-holds': { name: 'Rook pins that hold the piece', about: 'Every pin by a rook that holds the pinned piece, so it cannot take.' },
  'queen-wins': { name: 'Queen pins that win the piece', about: 'Every pin by a queen that wins the pinned piece, which cannot get away.' },
  'queen-holds': { name: 'Queen pins that hold the piece', about: 'Every pin by a queen that holds the pinned piece, so it cannot take.' },
  'bishop-wins': { name: 'Bishop pins that win the piece', about: 'Every pin by a bishop that wins the pinned piece, which cannot get away.' },
  'bishop-holds': { name: 'Bishop pins that hold the piece', about: 'Every pin by a bishop that holds the pinned piece, so it cannot take.' },
  'rook-king': { name: 'Rook skewers through the king', about: 'Every skewer by a rook that checks the king and wins the piece behind it.' },
  'rook-piece': { name: 'Rook skewers through another piece', about: 'Every skewer by a rook that attacks a valuable piece and wins the one behind it.' },
  'queen-king': { name: 'Queen skewers through the king', about: 'Every skewer by a queen that checks the king and wins the piece behind it.' },
  'queen-piece': { name: 'Queen skewers through another piece', about: 'Every skewer by a queen that attacks a valuable piece and wins the one behind it.' },
  'bishop-king': { name: 'Bishop skewers through the king', about: 'Every skewer by a bishop that checks the king and wins the piece behind it.' },
  'bishop-piece': { name: 'Bishop skewers through another piece', about: 'Every skewer by a bishop that attacks a valuable piece and wins the one behind it.' },
  'queen-attack': { name: 'Queen attacks opened by another piece', about: 'Every move that opens a queen’s line, so the queen behind it can take something next.' },
  'queen-check': { name: 'Queen checks uncovered by another piece', about: 'Every move that uncovers a check from the queen behind it.' },
  'rook-attack': { name: 'Rook attacks opened by another piece', about: 'Every move that opens a rook’s line, so the rook behind it can take something next.' },
  'rook-check': { name: 'Rook checks uncovered by another piece', about: 'Every move that uncovers a check from the rook behind it.' },
  'bishop-attack': { name: 'Bishop attacks opened by another piece', about: 'Every move that opens a bishop’s line, so the bishop behind it can take something next.' },
  'bishop-check': { name: 'Bishop checks uncovered by another piece', about: 'Every move that uncovers a check from the bishop behind it.' },
}

/** The families that are a whole Lichess theme, whose sentence is the theme's own. */
const THEME_NAMES: Record<TacticThemeKey, string> = {
  'advanced-pawn': 'Advanced pawn',
  'attacking-f-pawn': 'Attacking f2 or f7',
  'capturing-defender': 'Capturing the defender',
  'double-check': 'Double check',
  'exposed-king': 'Exposed king',
  'hanging-piece': 'Hanging piece',
  'kingside-attack': 'Kingside attack',
  'queenside-attack': 'Queenside attack',
  sacrifice: 'Sacrifice',
  'trapped-piece': 'Trapped piece',
  attraction: 'Attraction',
  clearance: 'Clearance',
  'collinear-move': 'Collinear move',
  'defensive-move': 'Defensive move',
  deflection: 'Deflection',
  'discovered-check': 'Discovered check',
  interference: 'Interference',
  intermezzo: 'Intermezzo',
  'quiet-move': 'Quiet move',
  'x-ray-attack': 'X-ray attack',
  zugzwang: 'Zugzwang',
  'anastasia-mate': 'Anastasia’s mate',
  'arabian-mate': 'Arabian mate',
  'back-rank-mate': 'Back rank mate',
  'balestra-mate': 'Balestra mate',
  'blind-swine-mate': 'Blind swine mate',
  'boden-mate': 'Boden’s mate',
  'corner-mate': 'Corner mate',
  'double-bishop-mate': 'Double bishop mate',
  'dovetail-mate': 'Dovetail mate',
  'epaulette-mate': 'Epaulette mate',
  'hook-mate': 'Hook mate',
  'kill-box-mate': 'Kill box mate',
  'morphys-mate': 'Morphy’s mate',
  'opera-mate': 'Opera mate',
  'pillsburys-mate': 'Pillsbury’s mate',
  'smothered-mate': 'Smothered mate',
  'swallowstail-mate': 'Swallow tail mate',
  'triangle-mate': 'Triangle mate',
  'vukovic-mate': 'Vukovic mate',
}

/** A family's name, and what its puzzles have in common. */
export function describeFamily(family: TacticFamilyKey) {
  if (isTacticThemeKey(family)) {
    const name = THEME_NAMES[family]
    return { name, about: themeDescription(familyTheme(family)) }
  }
  return PIECE_FAMILIES[family]
}

/** A family's or group's name, and what its puzzles have in common. */
export function describeSet({ family, group }: TacticSet) {
  const text = group === undefined ? null : tacticGroupText(family, group)
  if (text === null) return describeFamily(family)
  return { name: text.name, about: text.moves ?? 'Every puzzle with this pattern, whatever comes before it.' }
}
