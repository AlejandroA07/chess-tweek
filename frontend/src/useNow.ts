import { useEffect, useState } from 'react'

/**
 * The current time in milliseconds, refreshed every second while `running` is true.
 * Reading the clock here, and not during render, keeps rendering pure.
 */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [running])
  return now
}
