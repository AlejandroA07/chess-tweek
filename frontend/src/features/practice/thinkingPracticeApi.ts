/** The thinking routine Guided Game asks before every owner move: Read, Choose, Test, Verify. */
export const STEPS = ['read', 'choose', 'test', 'verify'] as const
export type Step = (typeof STEPS)[number]
export type HelpLevel = 'full' | 'cues' | 'none'

/** One step's answer: free text, or an explicit Not sure (text then optional). */
export type Answer = { text: string; notSure: boolean }
