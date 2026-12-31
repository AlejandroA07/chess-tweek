// What each tactic and its choices are called (docs/specs/tactical-recognition.md, "The choices").
import { themeDescription } from './puzzleThemes'
import type { TacticKey } from './tacticsApi'

const PIECES: Record<string, string> = {
  queen: 'Queen', rook: 'Rook', bishop: 'Bishop', knight: 'Knight', pawn: 'Pawn', king: 'King',
}

/** A choice's label, and the name of each value it can have, in the order they are offered. */
export type ChoiceText = { label: string; values: Record<string, string> }

type TacticText = { name: string; first: ChoiceText; second: ChoiceText | null }

const piece = (label: string): ChoiceText => ({ label, values: PIECES })
const MATE = { mate: 'Leads to mate', other: 'Wins something back' }

const TACTICS: Record<TacticKey, TacticText> = {
  fork: { name: 'Fork', first: piece('Piece that forks'), second: null },
  pin: {
    name: 'Pin', first: piece('Piece that pins'),
    second: { label: 'What the pin does', values: { takes: 'Takes the piece', holds: 'Holds the piece' } },
  },
  skewer: {
    name: 'Skewer', first: piece('Piece that skewers'),
    second: { label: 'What it goes through', values: { king: 'Through the king', piece: 'Through another piece' } },
  },
  discoveredAttack: {
    name: 'Discovered attack', first: piece('Piece whose line opens'),
    second: { label: 'What it does', values: { check: 'Gives check', attack: 'Attacks a piece' } },
  },
  doubleCheck: { name: 'Double check', first: piece('Piece that moves'), second: null },
  sacrifice: { name: 'Sacrifice', first: piece('Piece you give up'), second: { label: 'What follows', values: MATE } },
  attraction: { name: 'Attraction', first: piece('Piece you offer'), second: piece('Piece you lure') },
  deflection: { name: 'Deflection', first: piece('Piece you pull away'), second: piece('Piece you do it with') },
  capturingDefender: {
    name: 'Capturing the defender', first: piece('Defender you take'), second: piece('Piece that takes it'),
  },
  interference: { name: 'Interference', first: piece('Piece whose line you block'), second: piece('Piece that steps in') },
  clearance: { name: 'Clearance', first: piece('Piece that uses the open line'), second: piece('Piece that moves away') },
  hangingPiece: { name: 'Hanging piece', first: piece('Piece you can take'), second: piece('Piece that takes it') },
  trappedPiece: { name: 'Trapped piece', first: piece('Piece that is trapped'), second: piece('Piece that traps it') },
  intermezzo: {
    name: 'Intermezzo', first: piece('Piece that plays the in-between move'),
    // The few in-between moves that do neither are only in Mixed.
    second: { label: 'How it gains time', values: { check: 'With check', takes: 'By taking' } },
  },
  quietMove: {
    name: 'Quiet move', first: piece('Piece that moves'),
    second: { label: 'What follows', values: { mate: 'Leads to mate', other: 'Does not lead to mate' } },
  },
  defensiveMove: {
    name: 'Defensive move', first: piece('Piece that defends'),
    second: { label: 'What it answers', values: { check: 'Answers a check', quiet: 'A quiet move' } },
  },
  xRayAttack: { name: 'X-ray attack', first: piece('Piece that attacks'), second: null },
  collinearMove: { name: 'Collinear move', first: piece('Piece that moves'), second: null },
  attackingF2F7: { name: 'Attacking f2 or f7', first: piece('Piece that attacks'), second: null },
}

export function tacticText(tactic: TacticKey): TacticText & { about: string } {
  return { ...TACTICS[tactic], about: themeDescription(tactic) }
}
