// The Imported page's addresses (docs/specs/imported-page.md): the page, one import, and one
// position of its package on the board.

export const IMPORTED = '#/imported'

export type ImportedRoute =
  | { kind: 'home' }
  | { kind: 'import'; importId: number }
  | { kind: 'position'; importId: number; number: number }

export function importedRoute(hash: string): ImportedRoute | null {
  if (hash === IMPORTED) return { kind: 'home' }
  const match = /^#\/imported\/([1-9][0-9]{0,14})(?:\/positions\/([1-9][0-9]{0,3}))?$/.exec(hash)
  if (match === null) return null
  const importId = Number(match[1])
  return match[2] === undefined
    ? { kind: 'import', importId }
    : { kind: 'position', importId, number: Number(match[2]) }
}

export function importHref(importId: number): string {
  return `${IMPORTED}/${importId}`
}

export function positionHref(importId: number, number: number): string {
  return `${importHref(importId)}/positions/${number}`
}
