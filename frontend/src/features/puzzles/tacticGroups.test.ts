import { describe, expect, it } from 'vitest'
import { tacticGroupText } from './tacticGroups'
import type { TacticFamilyKey } from './tacticPatternsApi'

describe('tacticGroupText', () => {
  it.each<[TacticFamilyKey, string, string]>([
    ['knight', 'n-kq', 'Knight forks king and queen'],
    ['knight', 'nx-krr', 'Knight takes and forks king and two rooks'],
    ['queen', 'q-krbn', 'Queen forks king, rook, bishop and knight'],
    ['queen', 'qx-kr-m', 'Queen takes and forks king and rook, then mates'],
    ['bishop-wins', 'b-q-w', 'Bishop pins the queen and wins it'],
    ['rook-holds', 'r-p-h', 'Rook pins the pawn and holds it'],
    ['rook-king', 'r-k-q', 'Rook skewers the king and wins the queen'],
    ['bishop-piece', 'b-q-r', 'Bishop skewers the queen and wins the rook'],
    ['queen-attack', 'q-n-r-a', 'Knight opens the queen’s line to the rook'],
    ['rook-check', 'r-b-k-c', 'Bishop uncovers a check from the rook'],
    ['rook-check', 'r-n-k-d', 'Knight and rook give double check'],
    ['smothered-mate', 'n-alone', 'Knight mates alone'],
    ['advanced-pawn', 'p-step', 'Pawn reaches the seventh rank'],
    ['advanced-pawn', 'px-q', 'Pawn takes and promotes to a queen'],
    ['attacking-f-pawn', 'b-p', 'Bishop takes the pawn on f2 or f7'],
    ['capturing-defender', 'b-n-q', 'Bishop takes the knight that guards the queen'],
    ['capturing-defender', 'r-n-mate', 'Rook takes the knight that stops mate'],
    ['double-check', 'n-r', 'Knight and rook give double check'],
    ['hanging-piece', 'q-r', 'Queen takes the hanging rook'],
    ['trapped-piece', 'p-n', 'Pawn traps the knight'],
    ['sacrifice', 'q-mate', 'Queen sacrifice, then mate'],
    ['exposed-king', 'nq-other', 'Attack with knight and queen, without mate'],
    ['kingside-attack', 'q-mate', 'Attack with queen, then mate'],
    ['opera-mate', 'r-b', 'Rook mates with bishop'],
    ['hook-mate', 'r-knp', 'Rook mates with king, knight and pawn'],
  ])('names a group by target: %s %s', (family, key, name) => {
    expect(tacticGroupText(family, key)).toEqual({ name, moves: null })
  })

  it.each<[TacticFamilyKey, string, string]>([
    ['knight', '_n-kq', 'The first move is the fork.'],
    ['knight', 'qxc.kx_n-kq', 'Before the fork: queen takes with check, king takes.'],
    ['knight', 'p=qc.r.o.px=n_n-kq',
      'Before the fork: pawn promotes to a queen with check, rook moves, king castles, pawn takes and promotes to a knight.'],
    ['knight', 'oc.k_n-kq', 'Before the fork: king castles with check, king moves.'],
    ['bishop-wins', 'qc.k.b_b-q-w', 'Up to the pin: queen checks, king moves, bishop moves.'],
    ['rook-king', 'rc_r-k-q', 'Up to the skewer: rook checks.'],
    ['rook-attack', 'bxc_r-b-q-a', 'Up to the open line: bishop takes with check.'],
    ['smothered-mate', '_n-alone', 'The first move is the mate.'],
    ['trapped-piece', '_p-n', 'It starts with the first move.'],
    ['double-check', 'qx.k_n-r', 'Before it: queen takes, king moves.'],
    ['sacrifice', 'qc.nx_q-mate', 'Up to the sacrifice: queen checks, knight takes.'],
    ['hanging-piece', 'qx_q-n', 'The solution: queen takes.'],
    ['queenside-attack', 'qc.k.rc_qr-mate', 'The solution: queen checks, king moves, rook checks.'],
    ['opera-mate', 'qc.nx_r-b', 'Before the mate: queen checks, knight takes.'],
  ])('tells the moves of a group by exact moves: %s %s', (family, key, moves) => {
    expect(tacticGroupText(family, key)?.moves).toBe(moves)
  })

  it.each<[TacticFamilyKey, string]>([
    ['queen', 'n-kq'],
    ['rook-wins', 'r-p-h'],
    ['rook-piece', 'r-k-q'],
    ['rook-attack', 'r-b-k-c'],
    ['knight', 'n-k'],
    ['knight', 'zz_n-kq'],
    ['knight', 'q.._n-kq'],
    ['knight', 'knight'],
    ['knight', '_'],
    ['knight', 'n-alone'],
    ['smothered-mate', 'n-k-q'],
    ['smothered-mate', 'n-'],
    ['advanced-pawn', 'n-step'],
    ['capturing-defender', 'b-n'],
    ['hanging-piece', 'q-k'],
    ['sacrifice', 'k-mate'],
    ['kingside-attack', 'q-wins'],
  ])('reads no group of the family %s in %s', (family, key) => {
    expect(tacticGroupText(family, key)).toBeNull()
  })
})
