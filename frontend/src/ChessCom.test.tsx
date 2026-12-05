import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AdminChessCom } from './AdminChessCom'
import { DashboardRatings } from './DashboardRatings'
import { GameRetrievalPanel } from './GameRetrievalPanel'
import { openingLabel, parseGame } from './gameCatalog'

type Call = { url: string; method: string; body: unknown }

function server(handler: (call: Call) => Partial<Response>) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : null,
    }
    calls.push(call)
    return handler(call) as Response
  }))
  return calls
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Partial<Response> {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: new Headers(headers),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('Chess.com account on Admin', () => {
  it('saves, replaces, and removes the username', async () => {
    let saved: string | null = null
    const calls = server((call) => {
      if (call.method === 'GET') return json(200, { username: saved })
      if (call.method === 'PUT') {
        saved = (call.body as { username: string }).username
        return json(200, { username: saved })
      }
      saved = null
      return { ok: true, status: 204 }
    })
    render(<AdminChessCom onSessionFailure={vi.fn()} />)

    const input = await screen.findByLabelText('Chess.com username')
    expect(screen.getByText(/Required to get chess.com games/)).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '  Owner_Name-1  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Username' }))

    expect(await screen.findByText('Saved. Get Chess.com Games now uses Owner_Name-1.'))
      .toBeInTheDocument()
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ username: 'Owner_Name-1' })

    fireEvent.click(screen.getByRole('button', { name: 'Remove Username' }))
    expect(await screen.findByText('Username removed. Stored chess.com games were kept.'))
      .toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Username' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Chess.com username')).toHaveFocus()
    expect(calls.map((call) => call.method)).toEqual(['GET', 'PUT', 'DELETE'])
  })

  it('explains an invalid username without sending it', async () => {
    const calls = server(() => json(200, { username: null }))
    render(<AdminChessCom onSessionFailure={vi.fn()} />)

    fireEvent.change(await screen.findByLabelText('Chess.com username'), { target: { value: 'a b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Username' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter 3 to 25 letters, numbers, underscores, or hyphens.')
    expect(calls).toHaveLength(1)
  })

  it('offers Retry when the saved username cannot be loaded', async () => {
    let attempts = 0
    server(() => {
      attempts += 1
      return attempts === 1 ? json(503, { error: 'catalog_unavailable' }) : json(200, { username: 'owner' })
    })
    render(<AdminChessCom onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(await screen.findByDisplayValue('owner')).toBeInTheDocument()
  })

  it('returns to the connection prompt when the session has ended', async () => {
    server(() => json(401, { error: 'not_connected' }))
    const onSessionFailure = vi.fn()
    render(<AdminChessCom onSessionFailure={onSessionFailure} />)

    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

describe('Get Chess.com Games', () => {
  const panel = (onComplete = vi.fn()) => render(
    <GameRetrievalPanel
      site="chesscom"
      lichessUsername="ChessOwner"
      onClose={vi.fn()}
      onComplete={onComplete}
      onSessionFailure={vi.fn()}
    />,
  )

  it('sends the owner to Admin when no username is saved', async () => {
    server(() => json(200, { username: null }))
    panel()

    expect(await screen.findByRole('link', { name: 'Add your chess.com username on Admin' }))
      .toHaveAttribute('href', '#/admin')
    expect(screen.queryByRole('button', { name: 'Get Games' })).not.toBeInTheDocument()
  })

  it('offers Retry when the saved username cannot be read', async () => {
    let reads = 0
    server(() => {
      reads += 1
      return reads === 1 ? json(503, { error: 'catalog_unavailable' }) : json(200, { username: 'OwnerName' })
    })
    panel()

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('button', { name: 'Get Games' })).toBeInTheDocument()
  })

  it('returns to the connection prompt when the session has ended', async () => {
    server(() => json(401, { error: 'not_connected' }))
    const onSessionFailure = vi.fn()
    render(
      <GameRetrievalPanel
        site="chesscom"
        lichessUsername="ChessOwner"
        onClose={vi.fn()}
        onComplete={vi.fn()}
        onSessionFailure={onSessionFailure}
      />,
    )

    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
    expect(screen.queryByText(/could not be read/)).not.toBeInTheDocument()
  })

  it('moves focus to the Admin link when the username was removed meanwhile', async () => {
    server((call) => call.method === 'GET'
      ? json(200, { username: 'OwnerName' })
      : json(409, { error: 'chesscom_username_missing' }))
    panel()

    const submit = await screen.findByRole('button', { name: 'Get Games' })
    submit.focus()
    fireEvent.click(submit)

    await waitFor(() => expect(
      screen.getByRole('link', { name: 'Add your chess.com username on Admin' }),
    ).toHaveFocus())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('retrieves a batch with the saved username and reports skipped games', async () => {
    const calls = server((call) => call.method === 'GET'
      ? json(200, { username: 'OwnerName' })
      : json(200, {
          requested: 5, received: 5, rejected: 7, created: 3, updated: 1, unchanged: 1, before: '2026-11-01',
        }))
    const onComplete = vi.fn()
    panel(onComplete)

    expect(await screen.findByText('OwnerName')).toBeInTheDocument()
    expect(screen.getByText(/may not appear yet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /A number of games/ }))
    fireEvent.change(screen.getByLabelText('Number of games'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Games before'), { target: { value: '2026-11-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Get Games' }))

    expect(await screen.findByText(/Received 5 games from Chess.com\. 3 new, 1 updated, 1 unchanged\. 7 games that are not standard chess or could not be read were skipped\./))
      .toBeInTheDocument()
    expect(calls[1]).toEqual({
      url: '/api/chesscom/games/retrievals',
      method: 'POST',
      body: { count: 5, before: '2026-11-01' },
    })
    expect(onComplete).toHaveBeenCalledOnce()
  })

  it('gets every new game since the newest stored one by default and says when more remain', async () => {
    let posts = 0
    const calls = server((call) => {
      if (call.method === 'GET') return json(200, { username: 'OwnerName' })
      posts += 1
      return json(200, posts === 1
        ? { requested: 200, received: 200, rejected: 3, created: 199, updated: 0, unchanged: 1, before: null, mode: 'new', moreAvailable: true }
        : { requested: 200, received: 1, rejected: 0, created: 0, updated: 0, unchanged: 1, before: null, mode: 'new', moreAvailable: false })
    })
    const onComplete = vi.fn()
    panel(onComplete)

    const newGames = await screen.findByRole('radio', { name: /New games since your newest stored game/ })
    expect(newGames).toBeChecked()
    expect(screen.queryByLabelText('Number of games')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Get Games' }))

    expect(await screen.findByText(
      'Stored 199 new Chess.com games. 3 games that are not standard chess or could not be read were skipped.'
        + ' There are more new games: choose Get Games again to continue from here.',
    )).toBeInTheDocument()
    expect(calls[1]).toEqual({ url: '/api/chesscom/games/retrievals', method: 'POST', body: { mode: 'new' } })

    fireEvent.click(screen.getByRole('button', { name: 'Get Games' }))
    expect(await screen.findByText('No new Chess.com games were found since your newest stored game.'))
      .toBeInTheDocument()
    expect(onComplete).toHaveBeenCalledTimes(2)
  })

  it('points to a batch by number when a run stopped at its limit without a new game', async () => {
    server((call) => call.method === 'GET'
      ? json(200, { username: 'OwnerName' })
      : json(200, { requested: 200, received: 1, rejected: 40, created: 0, updated: 0, unchanged: 1, before: null, mode: 'new', moreAvailable: true }))
    panel()

    fireEvent.click(await screen.findByRole('button', { name: 'Get Games' }))

    expect(await screen.findByText(/would read the same months\. Choose A number of games/)).toBeInTheDocument()
    expect(screen.queryByText(/choose Get Games again/)).not.toBeInTheDocument()
  })

  it('asks for a first batch by number when no Chess.com game is stored yet', async () => {
    server((call) => call.method === 'GET'
      ? json(200, { username: 'OwnerName' })
      : json(409, { error: 'chesscom_no_stored_games' }))
    panel()

    fireEvent.click(await screen.findByRole('button', { name: 'Get Games' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No Chess.com games are stored yet, so there is no newest game to start from. Choose A number of games for your first download.',
    )
  })

  it('rejects a new-games answer that does not match the request', async () => {
    server((call) => call.method === 'GET'
      ? json(200, { username: 'OwnerName' })
      : json(200, { requested: 5, received: 5, rejected: 0, created: 5, updated: 0, unchanged: 0, before: null }))
    panel()

    fireEvent.click(await screen.findByRole('button', { name: 'Get Games' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your stored library was not changed.')
  })

  it.each([
    [json(404, { error: 'chesscom_player_not_found' }), 'Chess.com has no player with this username.'],
    [json(429, { error: 'chesscom_rate_limited' }, { 'Retry-After': '90' }), 'Chess.com asked us to wait 90 seconds'],
    [json(502, { error: 'invalid_chesscom_response' }), 'Your stored library was not changed.'],
  ])('explains a recoverable failure', async (response, message) => {
    server((call) => call.method === 'GET' ? json(200, { username: 'OwnerName' }) : response)
    panel()

    fireEvent.click(await screen.findByRole('button', { name: 'Get Games' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})

describe('Ratings on Dashboard', () => {
  const context = (rapid: Array<{ playedAt: string; rating: number }>) => ({
    ratings: ['rapid', 'blitz', 'bullet', 'classical'].map((speed) => ({
      speed,
      gamesCounted: speed === 'rapid' ? rapid.length : speed === 'blitz' ? 1 : 0,
      latestChange: null,
      points: speed === 'rapid' ? rapid : speed === 'blitz' ? [{ playedAt: '2026-11-01T00:00:00Z', rating: 1500 }] : [],
    })),
    botRecord: {
      wins: 0, draws: 0, losses: 0, games: 0, lowestRating: null, highestRating: null, groups: [],
    },
  })

  it('shows the Lichess Rapid rating and beside it the latest stored Chess.com Rapid rating', async () => {
    const calls = server(() => json(200, context([
      { playedAt: '2026-11-01T00:00:00Z', rating: 1290 },
      { playedAt: '2026-11-02T00:00:00Z', rating: 1312 },
    ])))
    render(<DashboardRatings lichessRapid={1902} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('article', { name: 'Lichess Rapid rating' })).toHaveTextContent('LichessRapid1,902')
    await waitFor(() => expect(screen.getByRole('article', { name: 'Chess.com Rapid rating' }))
      .toHaveTextContent('Chess.comRapid1,312'))
    // Only Rapid: no other speed is shown.
    expect(screen.queryByText('1,500')).not.toBeInTheDocument()
    expect(calls[0].url).toBe('/api/dashboard/rating-context?source=chesscom')
  })

  it('says Not rated when a site has no Rapid rating', async () => {
    server(() => json(200, context([])))
    render(<DashboardRatings lichessRapid={null} onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('article', { name: 'Lichess Rapid rating' })).toHaveTextContent('Not rated')
    await waitFor(() => expect(screen.getByRole('article', { name: 'Chess.com Rapid rating' }))
      .toHaveTextContent('Not rated'))
  })

  it('says when the Chess.com rating could not be loaded', async () => {
    server(() => json(503, {}))
    render(<DashboardRatings lichessRapid={1902} onSessionFailure={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('article', { name: 'Chess.com Rapid rating' }))
      .toHaveTextContent('Could not be loaded'))
  })

  it('reports an expired session', async () => {
    server(() => json(401, { error: 'not_connected' }))
    const onSessionFailure = vi.fn()
    render(<DashboardRatings lichessRapid={1902} onSessionFailure={onSessionFailure} />)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

describe('Chess.com games in the catalog', () => {
  it('accepts an opening known only by its ECO code', () => {
    const game = parseGame({
      id: '145200000001',
      source: 'chesscom',
      playedAt: '2026-11-10T18:03:21Z',
      result: 'loss',
      ownerColor: 'white',
      ownerRating: 1302,
      ownerRatingChange: null,
      opponent: { type: 'human', name: 'Rival_Player', rating: 1310, title: null, aiLevel: null },
      speed: 'rapid',
      rated: true,
      variant: 'standard',
      timeControl: { initialSeconds: 600, incrementSeconds: 5, daysPerTurn: null, label: '10+5' },
      opening: { eco: 'B12', name: null },
      moves: 34,
      analysis: { eligible: true, status: 'not_analyzed', myMoves: null, opponentMoves: null },
    })

    expect(game.source).toBe('chesscom')
    expect(openingLabel(game.opening!)).toBe('B12')
    expect(openingLabel({ eco: 'B12', name: 'Caro Kann Defense' })).toBe('B12 · Caro Kann Defense')
  })
})
