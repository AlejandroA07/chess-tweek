// Runs the built-in Stockfish for the app when the Mac has no working one
// (docs/specs/browser-stockfish.md). The server decides when: this page only asks it for commands,
// passes them to the engine's worker, and sends back what the engine prints.
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { CommandsResponse } from '../shared/api/apiTypes'
import { ENGINE_QUERY } from '../features/admin/engine'

export const ENGINE_FILE = '/engine/stockfish-19-lite-single.js'
const LOCK = 'chess-tweek-browser-engine'
/** As many lines as one report may hold (BrowserEngine.MAX_LINES). */
const MAX_LINES = 256
const RETRY_MS = 5_000

type Running = { task: string; worker: Worker; lines: string[]; sending: boolean }

/** Offers this page's engine while the app is open and its data can be read. */
export function useBrowserEngine(enabled: boolean) {
  const queryClient = useQueryClient()
  useEffect(() => {
    // Without these (an old browser, or the unit tests' DOM) the app works as before.
    if (!enabled || typeof Worker === 'undefined' || !('locks' in navigator)) return
    const stop = new AbortController()
    // Settings may have read the engine's status before this page offered its own.
    const onOffered = () => void queryClient.invalidateQueries({ queryKey: ENGINE_QUERY })
    // One tab at a time; another takes over when this one closes.
    navigator.locks.request(LOCK, { signal: stop.signal }, () => serveEngine(stop.signal, onOffered))
      .catch(() => undefined)
    return () => stop.abort()
  }, [enabled, queryClient])
}

/** Serves until {@code signal} aborts. */
export async function serveEngine(signal: AbortSignal, onOffered: () => void, retryMs = RETRY_MS) {
  const page = crypto.randomUUID()
  let running: Running | null = null
  let offered = false
  const stopEngine = () => {
    running?.worker.terminate()
    running = null
  }
  while (!signal.aborted) {
    // Any answer after the first means the server has seen this page.
    const work = await nextWork(page, runningTask(running), signal)
    if (signal.aborted) break
    if (work === null) {
      stopEngine()
      offered = false
      await pause(retryMs, signal)
      continue
    }
    if (work.replaced) {
      // Another browser serves now. This page asks again once the person comes back to it.
      stopEngine()
      offered = false
      await comeBack(signal)
      continue
    }
    if (work.task !== runningTask(running)) {
      stopEngine()
      if (work.task !== null) running = startEngine(page, work.task, signal)
    }
    for (const command of work.commands) postCommand(running, command)
    if (!offered) {
      offered = true
      onOffered()
    }
  }
  stopEngine()
}

function runningTask(running: Running | null) {
  return running === null ? null : running.task
}

function postCommand(running: Running | null, command: string) {
  running?.worker.postMessage(command)
}

function startEngine(page: string, task: string, signal: AbortSignal): Running {
  const running: Running = { task, worker: new Worker(ENGINE_FILE), lines: [], sending: false }
  running.worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (typeof data !== 'string') return
    running.lines.push(...data.split('\n').filter((line) => line !== ''))
    void sendLines(page, running, signal)
  }
  return running
}

/** Sends the printed lines in order, one request at a time. */
async function sendLines(page: string, running: Running, signal: AbortSignal) {
  if (running.sending) return
  running.sending = true
  while (running.lines.length > 0 && !signal.aborted) {
    const lines = running.lines.splice(0, MAX_LINES)
    const response = await post('/api/engine/browser/output', { page, task: running.task, lines }, signal)
    if (response === null || !response.ok) {
      // The task has ended or cannot be told; the next answer to nextWork says what to do.
      running.worker.terminate()
      running.lines = []
    }
  }
  running.sending = false
}

async function nextWork(page: string, task: string | null, signal: AbortSignal) {
  const response = await post('/api/engine/browser/commands', { page, task }, signal)
  if (response === null || !response.ok) return null
  try {
    return await response.json() as CommandsResponse
  } catch {
    return null
  }
}

async function post(url: string, body: object, signal: AbortSignal): Promise<Response | null> {
  try {
    return await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch {
    return null
  }
}

function pause(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, milliseconds)
    signal.addEventListener('abort', done)
  })
}

function comeBack(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      window.removeEventListener('focus', done)
      signal.removeEventListener('abort', done)
      resolve()
    }
    window.addEventListener('focus', done)
    signal.addEventListener('abort', done)
  })
}
