export const GUIDED_GAME = '#/training/thinking/game'

/** The link that reopens a saved game. */
export function savedGameHref(id: number) {
  return `${GUIDED_GAME}/${id}`
}
