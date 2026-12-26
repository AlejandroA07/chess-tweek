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
  ])('reads no group of the family %s in %s', (family, key) => {
    expect(tacticGroupText(family, key)).toBeNull()
  })
})
