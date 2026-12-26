import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serveEngine } from './browserEngine'

type Work = { task: string | null; commands: string[]; replaced: boolean }
type Sent = { url: string; body: { page: string; task: string | null; lines?: string[] } }

class FakeWorker {
  static made: FakeWorker[] = []
  posted: string[] = []
  terminated = false
  onmessage: ((event: { data: unknown }) => void) | null = null
  constructor(readonly url: string) {
    FakeWorker.made.push(this)
  }
  postMessage(command: string) {
    this.posted.push(command)
  }
  terminate() {
    this.terminated = true
  }
}

/** Answers each request for commands with the next step, and the output reports with success. */
function server(steps: (Work | 'fails')[]) {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(init.body as string) as Sent['body'] })
    if (url.endsWith('/output')) return Promise.resolve({ ok: true, status: 204 })
    const step = steps.shift()
    if (step === undefined) {
      // Waits like the server does, until the page closes.
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    }
    return Promise.resolve(step === 'fails' ? { ok: false, status: 500 } : { ok: true, json: () => Promise.resolve(step) })
  }))
  return sent
}

const work = (task: string | null, ...commands: string[]): Work => ({ task, commands, replaced: false })

describe('serveEngine', () => {
  let stop: AbortController
  beforeEach(() => {
    FakeWorker.made = []
    stop = new AbortController()
    vi.stubGlobal('Worker', FakeWorker)
  })
  afterEach(() => {
    stop.abort()
    vi.unstubAllGlobals()
  })

  it('starts an engine for a task, passes its commands on, and sends back its lines in order', async () => {
    const sent = server([work(null), work('a', 'uci'), work('a', 'isready')])
    const offered = vi.fn()
    void serveEngine(stop.signal, offered)

    await vi.waitFor(() => expect(FakeWorker.made[0]?.posted).toEqual(['uci', 'isready']))
    expect(FakeWorker.made).toHaveLength(1)
    expect(FakeWorker.made[0].url).toBe('/engine/stockfish-19-lite-single.js')
    expect(offered).toHaveBeenCalledTimes(1)

    FakeWorker.made[0].onmessage?.({ data: 'id name Stockfish\nuciok' })
    FakeWorker.made[0].onmessage?.({ data: 'readyok' })
    await vi.waitFor(() => {
      const outputs = sent.filter((request) => request.url.endsWith('/output'))
      expect(outputs.flatMap((request) => request.body.lines)).toEqual(['id name Stockfish', 'uciok', 'readyok'])
      expect(outputs.every((request) => request.body.task === 'a')).toBe(true)
    })
  })

  it('stops the engine when its task ends, and starts a new one for the next task', async () => {
    server([work('a', 'uci'), work(null), work('b', 'uci')])
    void serveEngine(stop.signal, () => {})

    await vi.waitFor(() => expect(FakeWorker.made).toHaveLength(2))
    expect(FakeWorker.made[0].terminated).toBe(true)
    expect(FakeWorker.made[1].terminated).toBe(false)
    stop.abort()
    await vi.waitFor(() => expect(FakeWorker.made[1].terminated).toBe(true))
  })

  it('asks again after a failure', async () => {
    const sent = server(['fails', 'fails', work('a', 'uci')])
    const added = vi.spyOn(stop.signal, 'addEventListener')
    const removed = vi.spyOn(stop.signal, 'removeEventListener')
    void serveEngine(stop.signal, () => {}, 1)

    await vi.waitFor(() => expect(FakeWorker.made[0]?.posted).toEqual(['uci']))
    expect(sent.length).toBeGreaterThan(2)
    // Nothing is left behind by the waits, however long the server is away.
    expect(removed.mock.calls.length).toBe(2)
    expect(added.mock.calls.filter(([, listener]) => removed.mock.calls.some(([, gone]) => gone === listener))).toHaveLength(2)
  })

  it('stops asking once another browser serves, until the person comes back', async () => {
    const sent = server([work('a', 'uci'), { task: null, commands: [], replaced: true }, work('b', 'uci')])
    void serveEngine(stop.signal, () => {})

    await vi.waitFor(() => expect(FakeWorker.made[0]?.terminated).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(sent).toHaveLength(2)

    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(FakeWorker.made).toHaveLength(2))
  })
})
