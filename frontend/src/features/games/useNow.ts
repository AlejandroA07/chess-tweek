import { useEffect, useState } from 'react'

/**
 * The current time in milliseconds, refreshed every second while `running` is true.
 * Reading the clock here, and not during render, keeps rendering pure.
 */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    // The first tick comes at once, so a clock left over from an earlier run is never shown.
    const first = window.setTimeout(tick, 0)
    const timer = window.setInterval(tick, 1_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [running])
  return now
}
