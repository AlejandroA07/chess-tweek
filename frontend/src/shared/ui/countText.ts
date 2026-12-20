// Counts in status lines and cards, written the same way on every page.

export function formatCount(value: number) {
  return value.toLocaleString('en-US')
}

export function countText(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${formatCount(count)} ${many}`
}
