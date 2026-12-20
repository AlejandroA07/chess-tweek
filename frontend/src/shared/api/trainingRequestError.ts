/**
 * A failed training request with a short interface code. Each mode narrows the codes it uses;
 * shared handling, such as passing a lost session to the shell, reads only the code.
 */
export class TrainingRequestError<Code extends string = string> extends Error {
  constructor(readonly code: Code) {
    super(code)
  }
}

/** Whether a caught value is a TrainingRequestError, with its code typed as text. */
export function isTrainingRequestError(error: unknown): error is TrainingRequestError {
  return error instanceof TrainingRequestError
}
