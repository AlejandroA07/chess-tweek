import { TrainingRequestError } from './trainingRequestError'

/**
 * The Thinking Practice routine shared by Puzzle Loop and Guided Game: Read, Choose, Test, Verify,
 * with each step's cue and questions, from the bundled catalog.
 */
export const STEPS = ['read', 'choose', 'test', 'verify'] as const
export type Step = (typeof STEPS)[number]
export type HelpLevel = 'full' | 'cues' | 'none'
export type MoveResult = 'checked_answer' | 'not_checked' | 'not_sure'
export type ExerciseKind = 'assisted' | 'independent'
export type SelfAssessment = 'matched' | 'partly' | 'missed'

export type RoutineStep = { key: Step; title: string; cue: string; questions: string[] }

export type Catalog = {
  version: number
  title: string
  attribution: string
  routine: RoutineStep[]
}

export type Answer = { text: string; notSure: boolean }

export class PracticeRequestError extends TrainingRequestError<'unavailable'> {}

export const HELP_LABELS: Record<HelpLevel, string> = {
  full: 'Full questions',
  cues: 'Short cues',
  none: 'No prompts',
}

/** Help levels from most to least help; an attempt records the most help it used. */
export const HELP_ORDER: HelpLevel[] = ['full', 'cues', 'none']

const base = '/api/training/thinking-practice'

export async function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  const response = await fetch(base, { credentials: 'same-origin', signal })
  if (!response.ok) throw new PracticeRequestError('unavailable')
  return parseCatalog(await response.json())
}

function parseCatalog(value: unknown): Catalog {
  if (
    !isRecord(value) || value.key !== 'thinking-practice' ||
    !isInteger(value.version) || !isText(value.title, 100) || !isText(value.attribution, 400) ||
    !Array.isArray(value.routine) || value.routine.length !== STEPS.length
  ) throw new PracticeRequestError('unavailable')
  const routine = value.routine.map((step, index): RoutineStep => {
    if (!isRecord(step) || step.key !== STEPS[index] || !isText(step.title, 40) ||
        !isText(step.cue, 80) || !Array.isArray(step.questions) || step.questions.length < 1 ||
        !step.questions.every((question) => isText(question, 200))) {
      throw new PracticeRequestError('unavailable')
    }
    return { key: STEPS[index], title: step.title, cue: step.cue, questions: step.questions }
  })
  return { version: value.version, title: value.title, attribution: value.attribution, routine }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
