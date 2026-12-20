// The names of the tactics the server proves, for the coach cards and Own Puzzles. Plain text,
// apart from the coach so the Dashboard can read Own Puzzles without loading the coach.
import type { Tactic } from './reviewData'

export const TACTIC_TEXT: Record<Tactic['theme'], Record<Tactic['kind'], string>> = {
  allowed_mate: { allowed: 'Allowed mate', missed: 'Allowed mate' },
  missed_mate: { allowed: 'Missed mate', missed: 'Missed mate' },
  back_rank: { allowed: 'Back-rank mate', missed: 'Back-rank mate' },
  hanging_piece: { allowed: 'Hung a piece', missed: 'Missed a free piece' },
  fork: { allowed: 'Allowed a fork', missed: 'Missed a fork' },
  discovered_check: { allowed: 'Allowed a discovered check', missed: 'Missed a discovered check' },
  discovered_attack: { allowed: 'Allowed a discovered attack', missed: 'Missed a discovered attack' },
  pin: { allowed: 'Allowed a pin', missed: 'Missed a pin' },
  skewer: { allowed: 'Allowed a skewer', missed: 'Missed a skewer' },
  removing_defender: { allowed: 'Lost a defender', missed: 'Missed removing a defender' },
  trapped_piece: { allowed: 'Allowed a trapped piece', missed: 'Missed a trapped piece' },
  deflection: { allowed: 'Allowed a deflection', missed: 'Missed a deflection' },
  in_between_move: { allowed: 'Allowed an in-between move', missed: 'Missed an in-between move' },
  general_tactics: { allowed: 'Allowed a tactic', missed: 'Missed a tactic' },
}
