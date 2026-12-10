/**
 * The Thinking Practice routine's steps and answers, used by Guided Game: Read, Choose, Test, Verify.
 */
export const STEPS = ['read', 'choose', 'test', 'verify'] as const
export type Step = (typeof STEPS)[number]
export type HelpLevel = 'full' | 'cues' | 'none'

export type Answer = { text: string; notSure: boolean }
