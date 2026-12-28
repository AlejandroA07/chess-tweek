// A switch the page remembers on this computer (docs/specs/explorer.md, "The switches").
import { useState } from 'react'

function read(key: string, first: boolean) {
  try {
    const saved = localStorage.getItem(key)
    return saved === null ? first : saved === 'on'
  } catch {
    return first
  }
}

/** Whether the switch is on, {@code first} until it is used, and how to turn it. */
export function useStoredSwitch(key: string, first: boolean) {
  const [on, setOn] = useState(() => read(key, first))
  const turn = (next: boolean) => {
    setOn(next)
    try {
      localStorage.setItem(key, next ? 'on' : 'off')
    } catch {
      // The choice then lasts for this visit only.
    }
  }
  return [on, turn] as const
}
