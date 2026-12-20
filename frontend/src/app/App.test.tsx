import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '../test/render'
import { App } from './App'
import { requestBody, requestUrl, settle } from '../test/fetchStub'

describe('App', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => settle(() => {
        const url = requestUrl(input)

        if (url === '/api/health') {
          return { ok: true, json: () => Promise.resolve({ status: 'ok' }) }
        }

        if (url === '/api/lichess/session') {
          return { ok: true, json: () => Promise.resolve({ connected: false, account: null }) }
        }

        throw new Error(`Unexpected request: ${url}`)
      })),
    )
  })

  afterEach(() => vi.unstubAllGlobals())

  it('shows the approved shell with Dashboard selected', () => {
    render(<App />)

    const navigation = screen.getByRole('navigation', { name: 'Primary' })
    expect(within(navigation).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Dashboard',
      'Training',
      'Games',
      'Reports',
      'Puzzles',
      'Openings',
      'Settings',
    ])
    expect(within(navigation).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.queryByText('Backend ready')).not.toBeInTheDocument()
  })

  it('asks for a reload instead of showing the app when the install cookie is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => settle(() => {
        const url = requestUrl(input)
        if (url === '/api/lichess/session') {
          return { ok: false, status: 401, json: () => Promise.resolve({ error: 'install_key_required' }) }
        }
        throw new Error(`Unexpected request: ${url}`)
      })),
    )

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Reload Chess Tweek' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument()
  })

  it('treats any other refused session read as unavailable, not as a missing install cookie', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => settle(() => {
        const url = requestUrl(input)
        if (url === '/api/lichess/session') {
          return { ok: false, status: 401, json: () => Promise.resolve({ error: 'not_connected' }) }
        }
        throw new Error(`Unexpected request: ${url}`)
      })),
    )

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Lichess is temporarily unavailable' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Reload Chess Tweek' })).not.toBeInTheDocument()
  })

  function profileStub(session: unknown, profileRead: 'none' | 'fails', chessCom?: string | null) {
    const created: string[] = []
    let profile: unknown = null
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(session) }
      if (url === '/api/chesscom/player' && chessCom !== undefined) {
        return { ok: true, status: 200, json: () => Promise.resolve({ username: chessCom }) }
      }
      if (url === '/api/profile' && init?.method === 'POST') {
        const name = (JSON.parse(requestBody(init)) as { displayName: string }).displayName
        created.push(name)
        profile = { displayName: name, createdAt: '2026-12-16T09:00:00Z' }
        return { ok: true, status: 201, json: () => Promise.resolve({ profile }) }
      }
      if (url === '/api/profile') {
        return profileRead === 'fails'
          ? { ok: false, status: 503, json: () => Promise.resolve({}) }
          : { ok: true, json: () => Promise.resolve({ profile }) }
      }
      return { ok: false, status: 500, json: () => Promise.resolve({ error: 'internal' }) }
    }))
    vi.stubGlobal('fetch', fetchMock)
    return created
  }

  it('creates the profile without asking, named after the Chess.com username set in Admin', async () => {
    const created = profileStub(connectedSession(), 'none', 'ChessComOwner')

    render(<App />)

    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    await waitFor(() => expect(created).toEqual(['ChessComOwner']))
  })

  it('names the profile after the Lichess account when no Chess.com username is set', async () => {
    const created = profileStub(connectedSession(), 'none', null)

    render(<App />)

    await waitFor(() => expect(created).toEqual(['ChessOwner']))
  })

  it('names the profile after the Lichess account when the Chess.com username cannot be read', async () => {
    const created = profileStub(connectedSession(), 'none')

    render(<App />)

    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    await waitFor(() => expect(created).toEqual(['ChessOwner']))
  })

  it('names the profile Player when no Lichess account is connected', async () => {
    const created = profileStub({ connected: false, account: null }, 'none')

    render(<App />)

    await waitFor(() => expect(created).toEqual(['Player']))
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
  })

  it('creates nothing when the profile cannot be read', async () => {
    const created = profileStub({ connected: false, account: null }, 'fails')

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Connect your Lichess account' })).toBeInTheDocument()
    expect(created).toEqual([])
  })

  it('updates the route and selected navigation item', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('link', { name: 'Games' }))

    await waitFor(() => expect(window.location.hash).toBe('#/games'))
    // Games has sections, so it is marked as the current section; its Dashboard is the page.
    await waitFor(() => expect(screen.getByRole('link', { name: 'Games' })).toHaveAttribute(
      'aria-current',
      'true',
    ))
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('heading', { level: 1, name: 'Games Dashboard' })).toBeInTheDocument()
    expect((await screen.findAllByRole('link', { name: /^Open / })).map((link) => link.getAttribute('aria-label')))
      .toEqual([
        'Open All Games', 'Open Lichess Games', 'Open Chess.com Games', 'Open Analyzed Games',
        'Open Favorite Games', 'Open Saved Playthroughs',
      ])
  })

  it('shows the summary card and a card for every destination but Dashboard and Admin', async () => {
    render(<App />)
    const title = screen.getByRole('heading', { level: 1, name: 'Dashboard' })
    expect(title.parentElement).toHaveAttribute('data-centered', 'true')
    // The cards are drawn again once the connection check settles.
    await screen.findByRole('heading', { name: 'Connect your Lichess account' })
    const cards = screen.getByRole('list', { name: 'Destinations' })
    expect(within(cards).getAllByRole('link').map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')]))
      .toEqual([
        ['Open Training', '#/training/thinking'],
        ['Open Games', '#/games'],
        ['Open Reports', '#/reports'],
        ['Open Puzzles', '#/puzzles'],
        ['Open Openings', '#/openings'],
      ])
    // Beside the summary card: three, then two centred, compact so all five fit beside it.
    expect(cards).toHaveAttribute('data-columns', '3')
    expect(cards).toHaveAttribute('data-compact', 'true')
    expect(within(cards).getAllByText('Connect Lichess to see your progress')).toHaveLength(5)
    const summary = screen.getByRole('region', { name: 'Summary' })
    expect(within(summary).getByRole('heading', { name: 'Ratings' })).toBeInTheDocument()
    expect(within(summary).getByText('Connect Lichess to see your ratings')).toBeInTheDocument()
  })

  it('opens the Thinking Guide from the Training sub-menu', async () => {
    render(<App />)
    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Training' }).closest('li')!)
    fireEvent.click(within(screen.getByRole('list', { name: 'Training' }))
      .getByRole('link', { name: 'Thinking Guide' }))

    await waitFor(() => expect(window.location.hash).toBe('#/training/thinking-guide'))
    // Training is the current section; the Thinking Guide is the current page inside it.
    await waitFor(() => expect(screen.getByRole('link', { name: 'Training' }))
      .toHaveAttribute('aria-current', 'true'))
    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Training' }).closest('li')!)
    expect(within(screen.getByRole('list', { name: 'Training' }))
      .getByRole('link', { name: 'Thinking Guide' })).toHaveAttribute('aria-current', 'page')
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent(/^Thinking Guide$/)
    // Its cards page is a dashboard, centred, with the four cards in order and nothing of the old course.
    expect(title.parentElement).toHaveAttribute('data-centered', 'true')
    expect(within(await screen.findByRole('list', { name: 'Thinking Guide cards' })).getAllByRole('heading')
      .map((heading) => heading.textContent)).toEqual([
      'Opening Readiness', 'Active Middlegame Play', 'Calculation, Attack and Defense, and Plans',
      'Conversion and Endgame',
    ])
    expect(screen.queryByText('Five questions before you commit')).not.toBeInTheDocument()
    expect(screen.queryByText(/lessons completed/)).not.toBeInTheDocument()
  })

  it.each(['#/training', '#/training/lessons/read-the-last-move'])(
    "opens the Thinking Guide from the old course's address %s",
    (hash) => {
      window.location.hash = hash
      render(<App />)
      expect(window.location.hash).toBe('#/training/thinking-guide')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Thinking Guide$/)
    },
  )

  it('renders stored games as safe catalog cards for the connected account', async () => {
    const favoriteRequests: string[] = []
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/games/favorites') {
        return { ok: true, json: () => Promise.resolve({ games: [{ source: 'lichess', id: 'game0002' }] }) } as Response
      }
      if (url.endsWith('/favorite')) {
        favoriteRequests.push(`${init?.method} ${url}`)
        return { ok: true, status: 204 } as Response
      }

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return {
          ok: true,
          json: () => Promise.resolve({
            connected: true,
            account: {
              id: 'owner-id',
              username: 'ChessOwner',
              ratings: {
                bullet: 1801,
                blitz: 1765,
                rapid: 1902,
                classical: null,
                correspondence: 2020,
              },
              ratingsCheckedAt: '2026-12-17T12:00:00Z',
            },
          }),
        } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({
            total: 2,
            offset: 0,
            limit: 50,
            games: [
              {
                id: 'game0001',
                source: 'lichess',
                playedAt: '2026-11-11T00:00:00Z',
                result: 'win',
                ownerColor: 'white',
                ownerRating: 1800,
                ownerRatingChange: 8,
                opponent: {
                  type: 'bot',
                  name: 'StudyBot',
                  rating: 1750,
                  title: 'BOT',
                  aiLevel: null,
                },
                speed: 'blitz',
                rated: true,
                variant: 'standard',
                timeControl: {
                  initialSeconds: 300,
                  incrementSeconds: 3,
                  daysPerTurn: null,
                  label: '5+3',
                },
                opening: { eco: 'C20', name: "King's Pawn Game" },
                moves: 34,
                analysis: { eligible: true, status: 'not_analyzed', myMoves: null, opponentMoves: null },
              },
              {
                id: 'game0002',
                source: 'lichess',
                playedAt: '2026-11-10T00:00:00Z',
                result: 'loss',
                ownerColor: 'black',
                ownerRating: 1792,
                ownerRatingChange: null,
                opponent: {
                  type: 'human',
                  name: 'VariantPlayerWithAnIntentionallyLongDisplayNameForOverflow',
                  rating: 1810,
                  title: null,
                  aiLevel: null,
                },
                speed: 'rapid',
                rated: false,
                variant: 'crazyhouse',
                timeControl: {
                  initialSeconds: 600,
                  incrementSeconds: 5,
                  daysPerTurn: null,
                  label: '10+5',
                },
                opening: null,
                moves: 34,
                analysis: { eligible: false, status: 'unsupported_variant', myMoves: null, opponentMoves: null },
              },
            ],
          }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByText('2 stored games')).toBeInTheDocument()
    // The list is named by the page title alone; getting games lives on Admin.
    expect(screen.getByRole('heading', { level: 1, name: 'All Games' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Stored games' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Get Chess.com Games' })).not.toBeInTheDocument()
    const botCard = screen.getByRole('article', { name: 'Win against StudyBot' })
    expect(within(botCard).getByRole('heading', { name: "C20 · King's Pawn Game" })).toBeInTheDocument()
    expect(within(botCard).getByText('vs BOT StudyBot')).toBeInTheDocument()
    expect(within(botCard).getByText('1,750 · You 1,800 (+8)')).toBeInTheDocument()
    expect(within(botCard).getByText('Moves').nextElementSibling).toHaveTextContent('34')
    expect(within(botCard).queryByText('Variant')).not.toBeInTheDocument()
    expect(within(botCard).getByText('5+3 Blitz')).toBeInTheDocument()
    expect(within(botCard).getByText('My moves · Not analyzed')).toBeInTheDocument()
    expect(within(botCard).getByText('Opponent moves · Not analyzed')).toBeInTheDocument()
    expect(within(botCard).getByText('Bot')).toBeInTheDocument()
    const variantCard = screen.getByRole('article', {
      name: 'Loss against VariantPlayerWithAnIntentionallyLongDisplayNameForOverflow',
    })
    expect(within(variantCard).getByRole('heading', { name: 'Opening unavailable' })).toBeInTheDocument()
    expect(within(variantCard).getByText('vs VariantPlayerWithAnIntentionallyLongDisplayNameForOverflow'))
      .toBeInTheDocument()
    expect(within(variantCard).getByText('1,810 · You 1,792')).toBeInTheDocument()
    expect(screen.getByText('Catalog only — analysis unavailable')).toBeInTheDocument()

    const eligibleSelection = within(botCard).getByRole('checkbox', {
      name: 'Select game against StudyBot',
    })
    expect(eligibleSelection).toBeEnabled()
    expect(within(variantCard).getByRole('checkbox', {
      name: 'VariantPlayerWithAnIntentionallyLongDisplayNameForOverflow cannot be selected because analysis is unavailable',
    })).toBeDisabled()

    fireEvent.click(eligibleSelection)
    expect(screen.getByText('1 game selected')).toBeInTheDocument()
    expect(botCard).toHaveAttribute('data-selected', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }))
    expect(screen.queryByText('1 game selected')).not.toBeInTheDocument()
    expect(eligibleSelection).not.toBeChecked()

    // A star marks a favorite; it is pressed for the stored favorite and toggles the others.
    const variantStar = await within(variantCard).findByRole('button', {
      name: 'Favorite: game against VariantPlayerWithAnIntentionallyLongDisplayNameForOverflow',
    })
    expect(variantStar).toHaveAttribute('aria-pressed', 'true')
    const botStar = within(botCard).getByRole('button', { name: 'Favorite: game against StudyBot' })
    expect(botStar).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(botStar)
    expect(botStar).toHaveAttribute('aria-pressed', 'true')
    // Every star waits while a change is saved, so a quick second click cannot cross it.
    expect(variantStar).toBeDisabled()
    await waitFor(() => expect(variantStar).toBeEnabled())
    fireEvent.click(variantStar)
    await waitFor(() => expect(favoriteRequests).toEqual([
      'PUT /api/games/lichess/game0001/favorite',
      'DELETE /api/games/lichess/game0002/favorite',
    ]))
    expect(variantStar).toHaveAttribute('aria-pressed', 'false')
  })

  it('selects every eligible game in the filtered catalog, including unloaded pages', async () => {
    const eligible = catalogCard('game0001', 'EligiblePlayer', '2026-11-11T00:00:00Z')
    const unsupported = {
      ...catalogCard('game0002', 'VariantPlayer', '2026-11-10T00:00:00Z'),
      variant: 'crazyhouse',
      analysis: { eligible: false, status: 'unsupported_variant' as const, myMoves: null, opponentMoves: null },
    }
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 75, offset: 0, limit: 50, games: [eligible, unsupported] }),
        } as Response
      }
      if (url === '/api/games?offset=0&limit=1&analysis=eligible') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 61, offset: 0, limit: 1, games: [eligible] }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByText('2 of 75 stored games loaded')).toBeInTheDocument()
    // The selection tools wait until a game is selected or a filter narrows the games.
    expect(screen.queryByRole('button', { name: 'Select All Filtered' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select game against EligiblePlayer' }))
    expect(screen.getByText('1 game selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Select All Filtered' }))

    expect(await screen.findByText('61 games selected')).toBeInTheDocument()
    const eligibleSelection = screen.getByRole('checkbox', {
      name: 'Select game against EligiblePlayer',
    })
    expect(eligibleSelection).toBeChecked()
    expect(screen.getByRole('checkbox', {
      name: 'VariantPlayer cannot be selected because analysis is unavailable',
    })).toBeDisabled()
    expect(screen.getByText('All analysis-eligible games matching the current filters.'))
      .toBeInTheDocument()

    fireEvent.click(eligibleSelection)
    expect(screen.getByText('60 games selected')).toBeInTheDocument()
    expect(eligibleSelection).not.toBeChecked()

    fireEvent.click(eligibleSelection)
    expect(screen.getByText('61 games selected')).toBeInTheDocument()
    expect(eligibleSelection).toBeChecked()
  })

  it('explains when the filtered catalog contains no eligible games', async () => {
    const unsupported = {
      ...catalogCard('game0002', 'VariantPlayer', '2026-11-10T00:00:00Z'),
      variant: 'crazyhouse',
      analysis: { eligible: false, status: 'unsupported_variant' as const, myMoves: null, opponentMoves: null },
    }
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50' || url === '/api/games?offset=0&limit=50&color=white') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 1, offset: 0, limit: 50, games: [unsupported] }),
        } as Response
      }
      if (url === '/api/games?offset=0&limit=1&color=white&analysis=eligible') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 0, offset: 0, limit: 1, games: [] }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByText('1 stored game')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Color' }), { target: { value: 'white' } })
    expect(await screen.findByText('1 matching game')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Select All Filtered' }))

    expect(await screen.findByText('No analysis-eligible games match the current filters.'))
      .toBeInTheDocument()
    expect(screen.queryByText(/games selected/)).not.toBeInTheDocument()
  })

  it('combines the full catalog filters and changes its sort order', async () => {
    const catalogUrls: string[] = []
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url.startsWith('/api/games?')) {
        catalogUrls.push(url)
        const filtered = url.includes('result=loss')
          && url.includes('color=black')
          && url.includes('opening=C20')
          && url.includes('opponent=human')
          && url.includes('speed=blitz')
          && url.includes('from=2026-11-01')
          && url.includes('to=2026-11-10')
          && url.includes('analysis=not_analyzed')
          && url.includes('sort=oldest')
        const loss = {
          ...catalogCard('game0002', 'FilteredPlayer', '2026-11-10T00:00:00Z'),
          result: 'loss' as const,
          ownerColor: 'black' as const,
        }
        return {
          ok: true,
          json: () => Promise.resolve(filtered
            ? {
                total: 1,
                offset: 0,
                limit: url.includes('limit=1') ? 1 : 50,
                games: [loss],
              }
            : {
                total: 2,
                offset: 0,
                limit: 50,
                games: [
                  catalogCard('game0001', 'RecentPlayer', '2026-11-11T00:00:00Z'),
                  loss,
                ],
              }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByText('2 stored games')).toBeInTheDocument()

    // The fields stay hidden until Filter is pressed, and the variant is not offered.
    expect(screen.queryByRole('combobox', { name: 'Result' })).not.toBeInTheDocument()
    const filterButton = screen.getByRole('button', { name: 'Filter' })
    expect(filterButton).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(filterButton)
    expect(filterButton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('combobox', { name: 'Variant' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Result' }), {
      target: { value: 'loss' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Color' }), {
      target: { value: 'black' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Opening' }), {
      target: { value: 'C20' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Opponent type' }), {
      target: { value: 'human' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Speed' }), {
      target: { value: 'blitz' },
    })
    fireEvent.change(screen.getByLabelText('Games from'), {
      target: { value: '2026-11-01' },
    })
    fireEvent.change(screen.getByLabelText('Games to'), {
      target: { value: '2026-11-10' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Analysis' }), {
      target: { value: 'not_analyzed' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort games' }), {
      target: { value: 'oldest' },
    })

    expect(await screen.findByText('1 matching game')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Loss against FilteredPlayer' })).toBeInTheDocument()
    expect(catalogUrls).toContain(
      '/api/games?offset=0&limit=50&result=loss&color=black&opening=C20&opponent=human'
        + '&speed=blitz&from=2026-11-01&to=2026-11-10'
        + '&analysis=not_analyzed&sort=oldest',
    )
    expect(screen.getByRole('button', { name: 'Filter 8 on' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select All Filtered' }))
    expect(await screen.findByText('1 game selected')).toBeInTheDocument()
    expect(catalogUrls).toContain(
      '/api/games?offset=0&limit=1&result=loss&color=black&opening=C20&opponent=human'
        + '&speed=blitz&from=2026-11-01&to=2026-11-10'
        + '&analysis=not_analyzed&sort=oldest',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('2 stored games')).toBeInTheDocument()
    expect(screen.queryByText('1 game selected')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select All Filtered' })).not.toBeInTheDocument()

    // Analyzed only is the Analysis field's shortcut, and pressing it again turns it off.
    const analyzedOnly = screen.getByRole('button', { name: 'Analyzed only' })
    expect(analyzedOnly).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(analyzedOnly)
    expect(analyzedOnly).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: 'Analysis' })).toHaveValue('analyzed')
    await waitFor(() => expect(catalogUrls).toContain('/api/games?offset=0&limit=50&analysis=analyzed'))
    fireEvent.click(analyzedOnly)
    expect(analyzedOnly).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('combobox', { name: 'Analysis' })).toHaveValue('')
  })

  it('gets an older Lichess batch on Admin, and the game then appears under All Games', async () => {
    let catalogRequests = 0
    let retrievalRequest: RequestInit | undefined
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        catalogRequests += 1
        return {
          ok: true,
          json: () => Promise.resolve({
            total: 1,
            offset: 0,
            limit: 50,
            games: [catalogCard('game0001', 'OlderPlayer', '2026-11-01T00:00:00Z')],
          }),
        } as Response
      }
      if (url === '/api/lichess/games/retrievals') {
        retrievalRequest = init
        return {
          ok: true,
          json: () => Promise.resolve({
            requested: 5,
            received: 1,
            rejected: 0,
            created: 1,
            updated: 0,
            unchanged: 0,
            before: '2026-11-02',
          }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    window.history.replaceState(null, '', '/#/admin')
    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Get Lichess Games' }))
    const retrievalPanel = screen.getByRole('complementary', { name: 'Get Lichess Games' })
    expect(retrievalPanel).toHaveTextContent('Connected as ChessOwner')

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Number of games' }), {
      target: { value: '5' },
    })
    fireEvent.change(screen.getByLabelText('Games before'), {
      target: { value: '2026-11-02' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Get Games' }))

    expect(await screen.findByText(
      'Received 1 game from Lichess. 1 new, 0 updated, 0 unchanged.',
    )).toBeInTheDocument()
    expect(catalogRequests).toBe(0)

    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByRole('article', { name: 'Win against OlderPlayer' })).toBeInTheDocument()
    expect(retrievalRequest).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: 5, before: '2026-11-02' }),
    })
    expect(catalogRequests).toBe(1)
  })

  it('shows the safe retry time when Lichess rate-limits manual retrieval', async () => {
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/playthroughs') {
        return { ok: true, json: () => Promise.resolve({ playthroughs: [] }) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 0, offset: 0, limit: 50, games: [] }),
        } as Response
      }
      if (url === '/api/lichess/games/retrievals') {
        return {
          ok: false,
          status: 429,
          headers: new Headers({ 'Retry-After': '73' }),
          json: () => Promise.resolve({ error: 'lichess_rate_limited' }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    window.history.replaceState(null, '', '/#/admin')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Get Lichess Games' }))
    fireEvent.click(screen.getByRole('button', { name: 'Get Games' }))

    const retrievalPanel = screen.getByRole('complementary', { name: 'Get Lichess Games' })
    expect(await within(retrievalPanel).findByRole('alert')).toHaveTextContent(
      'Lichess asked us to wait 73 seconds before trying again.',
    )
    expect(screen.getByRole('button', { name: 'Get Games' })).toBeEnabled()
  })

  it('lists one site\'s games, without a Site field, and sends an empty list to Admin', async () => {
    const catalogUrls: string[] = []
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/health') return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      if (url.startsWith('/api/games?')) {
        catalogUrls.push(url)
        const lichess = url.includes('source=lichess')
        return {
          ok: true,
          json: () => Promise.resolve(lichess
            ? { total: 1, offset: 0, limit: 50, games: [catalogCard('game0001', 'SitePlayer', '2026-11-01T00:00:00Z')] }
            : { total: 0, offset: 0, limit: 50, games: [] }),
        } as Response
      }
      throw new Error(`Unexpected request: ${url}`)
    }))

    window.history.replaceState(null, '', '/#/games/lichess')
    render(<App />)
    expect(await screen.findByText('1 Lichess game')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Lichess Games' })).toBeInTheDocument()
    expect(catalogUrls).toContain('/api/games?offset=0&limit=50&source=lichess')

    // The site is the list's own condition: no Site field, and it is not a filter that is on.
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    expect(screen.queryByRole('combobox', { name: 'Site' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filter' })).not.toHaveTextContent('on')
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    expect(screen.getByText('No filters on')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Color' }), { target: { value: 'white' } })
    await waitFor(() => expect(catalogUrls).toContain('/api/games?offset=0&limit=50&source=lichess&color=white'))
    expect(screen.getByText('1 filter on')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(catalogUrls.at(-1)).toBe('/api/games?offset=0&limit=50&source=lichess'))
    expect(await screen.findByText('1 Lichess game')).toBeInTheDocument()

    window.history.replaceState(null, '', '/#/games/chesscom')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByRole('heading', { name: 'No Chess.com games yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Get games in Settings' })).toHaveAttribute('href', '#/settings')
  })

  it('lists only analyzed games, without the Analysis field or the Analyzed only toggle', async () => {
    const catalogUrls: string[] = []
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/health') return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      if (url.startsWith('/api/games?')) {
        catalogUrls.push(url)
        return {
          ok: true,
          json: () => Promise.resolve({ total: 1, offset: 0, limit: 50, games: [catalogCard('game0001', 'Analyzed', '2026-11-01T00:00:00Z')] }),
        } as Response
      }
      throw new Error(`Unexpected request: ${url}`)
    }))

    window.history.replaceState(null, '', '/#/games/analyzed')
    render(<App />)
    expect(await screen.findByText('1 analyzed game')).toBeInTheDocument()
    expect(catalogUrls).toContain('/api/games?offset=0&limit=50&analysis=analyzed')
    expect(screen.queryByRole('button', { name: 'Analyzed only' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    expect(screen.queryByRole('combobox', { name: 'Analysis' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Site' })).toBeInTheDocument()
  })

  it('lists only starred games under Favorite Games, and saved playthroughs on their own page', async () => {
    const catalogUrls: string[] = []
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/health') return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      if (url === '/api/games/favorites') {
        return { ok: true, json: () => Promise.resolve({ games: [{ source: 'lichess', id: 'game0001' }] }) } as Response
      }
      if (url === '/api/games/lichess/game0001/favorite') return { ok: true, status: 204 } as Response
      if (url === '/api/playthroughs') {
        return { ok: true, status: 200, json: () => Promise.resolve({ playthroughs: [] }) } as Response
      }
      if (url.startsWith('/api/games?')) {
        catalogUrls.push(url)
        return {
          ok: true,
          json: () => Promise.resolve({ total: 1, offset: 0, limit: 50, games: [catalogCard('game0001', 'StarredRival', '2026-11-01T00:00:00Z')] }),
        } as Response
      }
      throw new Error(`Unexpected request: ${url}`)
    }))

    window.history.replaceState(null, '', '/#/games/favorites')
    render(<App />)
    expect(await screen.findByText('1 favorite game')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Favorite Games' })).toBeInTheDocument()
    expect(catalogUrls).toContain('/api/games?offset=0&limit=50&favorite=true')
    // Favorites only is the list's own condition, not a filter that is on.
    expect(screen.getByRole('button', { name: 'Filter' })).not.toHaveTextContent('on')

    // Unstarring a game here takes it off the list at once.
    const star = await screen.findByRole('button', { name: 'Favorite: game against StarredRival' })
    expect(star).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(star)
    expect(await screen.findByRole('heading', { name: 'No favorite games yet' })).toBeInTheDocument()
    expect(screen.getByText('Star a game on its card to keep it here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open All Games' })).toHaveAttribute('href', '#/games/all')

    window.history.replaceState(null, '', '/#/games/playthroughs')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Saved Playthroughs' })).toBeInTheDocument()
    expect(await screen.findByText(/No saved playthroughs yet/)).toBeInTheDocument()
  })

  it('shows each list\'s count on the Games Dashboard and its sections in the sub-menu', async () => {
    const totals: Record<string, number> = {
      '/api/games?offset=0&limit=1': 120,
      '/api/games?offset=0&limit=1&source=lichess': 80,
      '/api/games?offset=0&limit=1&source=chesscom': 40,
      '/api/games?offset=0&limit=1&analysis=analyzed': 1,
      '/api/games?offset=0&limit=1&favorite=true': 3,
    }
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/health') return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      if (url === '/api/playthroughs') return { ok: true, status: 200, json: () => Promise.resolve({ playthroughs: [] }) } as Response
      if (url in totals) {
        return { ok: true, json: () => Promise.resolve({ total: totals[url], offset: 0, limit: 1, games: [] }) } as Response
      }
      throw new Error(`Unexpected request: ${url}`)
    }))

    window.history.replaceState(null, '', '/#/games')
    render(<App />)
    expect(await screen.findByText('120 stored games')).toBeInTheDocument()
    expect(await screen.findByText('80 Lichess games')).toBeInTheDocument()
    expect(await screen.findByText('40 Chess.com games')).toBeInTheDocument()
    expect(await screen.findByText('1 analyzed game')).toBeInTheDocument()
    expect(await screen.findByText('3 favorite games')).toBeInTheDocument()
    expect(await screen.findByText('No saved playthroughs yet')).toBeInTheDocument()
    // Six cards sit three across.
    expect(screen.getByRole('list', { name: 'Games lists' })).toHaveAttribute('data-columns', '3')
    expect(screen.getByRole('link', { name: 'Open Chess.com Games' })).toHaveAttribute('href', '#/games/chesscom')
    expect(screen.getByRole('heading', { level: 1, name: 'Games Dashboard' }).parentElement)
      .toHaveAttribute('data-centered', 'true')

    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Games' }).closest('li')!)
    const sections = screen.getByRole('list', { name: 'Games' })
    expect(within(sections).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Games Dashboard', 'All Games', 'Lichess Games', 'Chess.com Games', 'Analyzed Games',
      'Favorite Games', 'Saved Playthroughs',
    ])
    expect(within(sections).getByRole('link', { name: 'Games Dashboard' })).toHaveAttribute('aria-current', 'page')
  })

  it('loads older catalog pages without discarding visible games', async () => {
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({
            total: 2,
            offset: 0,
            limit: 50,
            games: [catalogCard('game0001', 'RecentPlayer', '2026-11-11T00:00:00Z')],
          }),
        } as Response
      }
      if (url === '/api/games?offset=1&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({
            total: 2,
            offset: 1,
            limit: 50,
            games: [catalogCard('game0002', 'OlderPlayer', '2026-11-10T00:00:00Z')],
          }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByText('1 of 2 stored games loaded')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load older games' }))

    expect(await screen.findByRole('article', { name: 'Win against OlderPlayer' })).toBeInTheDocument()
    const loadedCount = screen.getByText('2 stored games')
    expect(loadedCount).toBeInTheDocument()
    expect(loadedCount).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Load older games' })).not.toBeInTheDocument()
  })

  it('loads the next page by itself when the end of the list scrolls into view', async () => {
    // jsdom has no IntersectionObserver; this stand-in lets the test scroll the sentinel into view.
    const observers: { callback: IntersectionObserverCallback; targets: Element[] }[] = []
    vi.stubGlobal('IntersectionObserver', class {
      private readonly entry: { callback: IntersectionObserverCallback; targets: Element[] }
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, targets: [] }
        observers.push(this.entry)
      }
      observe(target: Element) { this.entry.targets.push(target) }
      disconnect() { this.entry.targets = [] }
    })
    const scrollIntoView = () => {
      for (const { callback, targets } of [...observers]) {
        if (targets.length > 0) {
          callback(targets.map((target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry), {} as IntersectionObserver)
        }
      }
    }
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/health') return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      const page = url.match(/^\/api\/games\?offset=(\d+)&limit=50$/)
      if (page !== null) {
        const offset = Number(page[1])
        return {
          ok: true,
          json: () => Promise.resolve({
            total: 3,
            offset,
            limit: 50,
            games: [catalogCard(`game000${offset + 1}`, `Player${offset + 1}`, `2026-11-1${5 - offset}T00:00:00Z`)],
          }),
        } as Response
      }
      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByText('1 of 3 stored games loaded')).toBeInTheDocument()

    // The page starts watching the end of the list in an effect after the count shows; scrolling
    // before then would reach no observer.
    await waitFor(() => expect(observers.some(({ targets }) => targets.length > 0)).toBe(true))
    act(() => scrollIntoView())
    expect(await screen.findByRole('article', { name: 'Win against Player2' })).toBeInTheDocument()
    // Scrolling never moves focus, so the page does not jump back to the count.
    expect(screen.getByText('2 of 3 stored games loaded')).not.toHaveFocus()

    // The page starts watching the end of the list in an effect after the count shows; scrolling
    // before then would reach no observer.
    await waitFor(() => expect(observers.some(({ targets }) => targets.length > 0)).toBe(true))
    act(() => scrollIntoView())
    expect(await screen.findByRole('article', { name: 'Win against Player3' })).toBeInTheDocument()
    expect(screen.getByText('3 stored games')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load older games' })).not.toBeInTheDocument()
  })

  it('stops loading by scroll when a page before the end comes back empty', async () => {
    const observers: { callback: IntersectionObserverCallback; targets: Element[] }[] = []
    vi.stubGlobal('IntersectionObserver', class {
      private readonly entry: { callback: IntersectionObserverCallback; targets: Element[] }
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, targets: [] }
        observers.push(this.entry)
      }
      observe(target: Element) { this.entry.targets.push(target) }
      disconnect() { this.entry.targets = [] }
    })
    const olderRequests: string[] = []
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/health') return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      if (url === '/api/lichess/session') return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 3, offset: 0, limit: 50, games: [catalogCard('game0001', 'Player1', '2026-11-15T00:00:00Z')] }),
        } as Response
      }
      if (url === '/api/games?offset=1&limit=50') {
        olderRequests.push(url)
        return { ok: true, json: () => Promise.resolve({ total: 3, offset: 1, limit: 50, games: [] }) } as Response
      }
      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByText('1 of 3 stored games loaded')).toBeInTheDocument()
    // The page starts watching the end of the list in an effect after the count shows; scrolling
    // before then would reach no observer.
    await waitFor(() => expect(observers.some(({ targets }) => targets.length > 0)).toBe(true))

    const scrollIntoView = () => {
      for (const { callback, targets } of [...observers]) {
        if (targets.length > 0) {
          callback(targets.map((target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry), {} as IntersectionObserver)
        }
      }
    }
    act(() => scrollIntoView())
    expect(await screen.findByText('Older games could not be loaded. Try again.')).toBeInTheDocument()
    act(() => scrollIntoView())
    act(() => scrollIntoView())
    expect(olderRequests).toHaveLength(1)
  })

  it('shows a safe catalog failure and retries without losing the app shell', async () => {
    let catalogRequests = 0
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        catalogRequests += 1
        if (catalogRequests === 1) return { ok: false, status: 503 } as Response
        return {
          ok: true,
          json: () => Promise.resolve({ total: 0, offset: 0, limit: 50, games: [] }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByRole('heading', { name: 'Stored games could not be loaded' }))
      .toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'All Games' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    const emptyHeading = await screen.findByRole('heading', { name: 'No stored games yet' })
    expect(emptyHeading).toBeInTheDocument()
    await waitFor(() => expect(emptyHeading.closest('section')).toHaveFocus())
    expect(catalogRequests).toBe(2)
  })

  it('shows rating losses and unchanged ratings with explicit signs', async () => {
    const loss = {
      ...catalogCard('game0001', 'LossPlayer', '2026-11-11T00:00:00Z'),
      result: 'loss',
      ownerRatingChange: -12,
    }
    const unchanged = {
      ...catalogCard('game0002', 'DrawPlayer', '2026-11-10T00:00:00Z'),
      result: 'draw',
      ownerRatingChange: 0,
    }
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 2, offset: 0, limit: 50, games: [loss, unchanged] }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    const lossCard = await screen.findByRole('article', { name: 'Loss against LossPlayer' })
    expect(within(lossCard).getByText('1,750 · You 1,800 (\u221212)')).toBeInTheDocument()
    const drawCard = screen.getByRole('article', { name: 'Draw against DrawPlayer' })
    expect(within(drawCard).getByText('1,750 · You 1,800 (\u00b10)')).toBeInTheDocument()
  })

  it('rejects a catalog card with an invalid rating change instead of rendering it', async () => {
    const invalid = {
      ...catalogCard('game0001', 'InvalidPlayer', '2026-11-11T00:00:00Z'),
      ownerRatingChange: 2.5,
    }
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: true,
          json: () => Promise.resolve({ total: 1, offset: 0, limit: 50, games: [invalid] }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByRole('heading', { name: 'Stored games could not be loaded' }))
      .toBeInTheDocument()
    expect(screen.queryByText('InvalidPlayer')).not.toBeInTheDocument()
  })

  it('updates the shared session when the catalog discovers revoked access', async () => {
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return { ok: true, json: () => Promise.resolve(connectedSession()) } as Response
      }
      if (url === '/api/games?offset=0&limit=50') {
        return {
          ok: false,
          status: 401,
          json: () => Promise.resolve({ error: 'not_connected' }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByRole('heading', { name: 'Connect Lichess to view stored games' }))
      .toBeInTheDocument()
    // The connection state lives on Dashboard and Admin, not in the header.
    expect(screen.queryByLabelText('Lichess account')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Open Dashboard' }))
    expect(await screen.findByRole('heading', { name: 'Connect your Lichess account' }))
      .toBeInTheDocument()
  })

  it('falls back to Dashboard for an unrecognized route', () => {
    window.history.replaceState(null, '', '/#/not-an-approved-route')

    render(<App />)

    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.queryByText('not-an-approved-route')).not.toBeInTheDocument()
  })

  it('shows an intentional empty state for every approved destination', async () => {
    render(<App />)

    const destinations = [
      ['Dashboard', 'Connect your Lichess account'],
      ['Games', 'Games Dashboard'],
      ['Reports', 'No saved reports yet'],
      ['Puzzles', 'Puzzles Dashboard'],
      ['Settings', 'Connect Lichess to change your settings'],
    ] as const

    for (const [destination, emptyStateHeading] of destinations) {
      fireEvent.click(screen.getByRole('link', { name: destination }))

      await waitFor(() =>
        expect(screen.getByRole('heading', { name: emptyStateHeading })).toBeInTheDocument(),
      )
    }
  })

  it('drops the Puzzles sections down under the header item on hover', async () => {
    render(<App />)
    const puzzles = screen.getByRole('link', { name: 'Puzzles' })
    const item = puzzles.closest('li')!
    expect(screen.queryByRole('list', { name: 'Puzzles' })).not.toBeInTheDocument()
    expect(puzzles).toHaveAttribute('aria-expanded', 'false')

    fireEvent.mouseEnter(item)
    const sections = screen.getByRole('list', { name: 'Puzzles' })
    expect(puzzles).toHaveAttribute('aria-expanded', 'true')
    expect(within(sections).getByRole('link', { name: 'Themes' })).toHaveAttribute('href', '#/puzzles/themes')
    expect(within(sections).getByRole('link', { name: 'Openings' })).toHaveAttribute('href', '#/puzzles/openings')
    expect(within(sections).queryByText('Planned')).not.toBeInTheDocument()
    expect(within(sections).getByRole('link', { name: 'Own Puzzles' })).toHaveAttribute('href', '#/puzzles/own')
    expect(within(sections).getByRole('link', { name: 'Repetition: normal puzzles' }))
      .toHaveAttribute('href', '#/puzzles/repetition')
    expect(within(sections).getByRole('link', { name: 'Repetition: own puzzles' }))
      .toHaveAttribute('href', '#/puzzles/own/repetition')
    fireEvent.mouseLeave(item)
    expect(screen.queryByRole('list', { name: 'Puzzles' })).not.toBeInTheDocument()

    // Choosing a section closes the menu; the item then marks Puzzles and the section its page.
    fireEvent.mouseEnter(item)
    fireEvent.click(within(screen.getByRole('list', { name: 'Puzzles' })).getByRole('link', { name: 'Themes' }))
    await waitFor(() => expect(window.location.hash).toBe('#/puzzles/themes'))
    expect(screen.queryByRole('list', { name: 'Puzzles' })).not.toBeInTheDocument()
    await waitFor(() => expect(puzzles).toHaveAttribute('aria-current', 'true'))
    fireEvent.mouseEnter(item)
    expect(within(screen.getByRole('list', { name: 'Puzzles' })).getByRole('link', { name: 'Themes' }))
      .toHaveAttribute('aria-current', 'page')
  })

  it('titles and centres the Puzzles Dashboard and names it in full in the sub-menu', () => {
    window.location.hash = '#/puzzles'
    render(<App />)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent(/^Puzzles Dashboard$/)
    expect(title.parentElement).toHaveAttribute('data-centered', 'true')

    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Puzzles' }).closest('li')!)
    const sections = screen.getByRole('list', { name: 'Puzzles' })
    expect(within(sections).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Puzzles Dashboard', 'Themes', 'Openings', 'Pattern ladders', 'Own Puzzles',
      'Repetition: normal puzzles', 'Repetition: own puzzles',
    ])
    expect(within(sections).getByRole('link', { name: 'Puzzles Dashboard' })).toHaveAttribute('aria-current', 'page')
  })

  it('titles and centres the Openings Dashboard and lists its pages in the sub-menu', async () => {
    window.location.hash = '#/openings'
    render(<App />)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent(/^Openings Dashboard$/)
    expect(title.parentElement).toHaveAttribute('data-centered', 'true')
    expect(await screen.findByRole('link', { name: 'Open My Openings' })).toHaveAttribute('href', '#/openings/mine')

    const openings = screen.getByRole('link', { name: 'Openings' })
    expect(openings).toHaveAttribute('aria-current', 'true')
    fireEvent.mouseEnter(openings.closest('li')!)
    const sections = screen.getByRole('list', { name: 'Openings' })
    expect(within(sections).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Openings Dashboard', 'Explorer', 'My Openings', 'Studies', 'Repertoires',
    ])
    expect(within(sections).getByRole('link', { name: 'Openings Dashboard' })).toHaveAttribute('aria-current', 'page')
  })

  it.each([
    ['#/openings/mine', 'My Openings', 'My Openings'],
    ['#/openings/studies', 'Studies', 'Studies'],
    ['#/openings/explore/line/e2e4', 'Explorer', 'Explorer'],
    ['#/openings/repertoires', 'Repertoires', 'Repertoires'],
    ['#/openings/repertoires/new/line/e2e4', 'Repertoires', 'Repertoires'],
    ['#/openings/repertoires/3/line/d2d4', 'Repertoire', 'Repertoires'],
  ])('titles %s and marks its sub-menu entry', (hash, title, entry) => {
    window.location.hash = hash
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(new RegExp(`^${title}$`))
    const openings = screen.getByRole('link', { name: 'Openings' })
    expect(openings).toHaveAttribute('aria-current', 'true')
    fireEvent.mouseEnter(openings.closest('li')!)
    expect(within(screen.getByRole('list', { name: 'Openings' })).getByRole('link', { name: entry }))
      .toHaveAttribute('aria-current', 'page')
  })

  it('opens a header sub-menu from the keyboard and closes it with Escape', () => {
    render(<App />)
    const training = screen.getByRole('link', { name: 'Training' })

    fireEvent.focus(training)
    const sections = screen.getByRole('list', { name: 'Training' })
    const links = within(sections).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([
      'Training Dashboard', 'Guided Game', 'Guided Reasoning', 'Openings Puzzles', 'Fork families', 'Thinking Guide',
    ])
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#/training/thinking', '#/training/thinking/game', '#/training/thinking/guided',
      '#/training/openings-puzzles', '#/training/fork-families', '#/training/thinking-guide',
    ])
    const practice = within(sections).getByRole('link', { name: 'Training Dashboard' })
    expect(practice).toHaveAttribute('href', '#/training/thinking')
    expect(within(sections).getByRole('link', { name: 'Thinking Guide' }))
      .toHaveAttribute('href', '#/training/thinking-guide')
    // The Training item itself opens the dashboard.
    expect(training).toHaveAttribute('href', '#/training/thinking')

    // Moving focus into the menu keeps it open; Escape closes it and returns to the item.
    fireEvent.blur(training, { relatedTarget: practice })
    fireEvent.focus(practice)
    expect(screen.getByRole('list', { name: 'Training' })).toBeInTheDocument()
    fireEvent.keyDown(practice, { key: 'Escape' })
    expect(screen.queryByRole('list', { name: 'Training' })).not.toBeInTheDocument()
    expect(training).toHaveFocus()
    fireEvent.focus(training)
    expect(screen.queryByRole('list', { name: 'Training' })).not.toBeInTheDocument()
    // Hovering still opens it.
    fireEvent.mouseEnter(training.closest('li')!)
    expect(screen.getByRole('list', { name: 'Training' })).toBeInTheDocument()
    fireEvent.mouseLeave(training.closest('li')!)

    // After focus leaves and comes back, focus opens it again; leaving for elsewhere closes it.
    fireEvent.blur(training, { relatedTarget: screen.getByRole('link', { name: 'Games' }) })
    fireEvent.focus(training)
    expect(screen.getByRole('list', { name: 'Training' })).toBeInTheDocument()
    fireEvent.blur(training, { relatedTarget: screen.getByRole('link', { name: 'Games' }) })
    expect(screen.queryByRole('list', { name: 'Training' })).not.toBeInTheDocument()
  })

  it('marks the current Training section in its sub-menu', () => {
    window.location.hash = '#/training/thinking'
    render(<App />)
    const training = screen.getByRole('link', { name: 'Training' })
    expect(training).toHaveAttribute('aria-current', 'true')
    // The Training dashboard's title names it in full.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Training Dashboard$/)
    // A dashboard centres its title and cards.
    expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveAttribute('data-centered', 'true')

    fireEvent.mouseEnter(training.closest('li')!)
    const sections = screen.getByRole('list', { name: 'Training' })
    expect(within(sections).getByRole('link', { name: 'Training Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(within(sections).getByRole('link', { name: 'Thinking Guide' })).not.toHaveAttribute('aria-current')
  })

  it.each([
    ['#/training/thinking/game', 'Guided Game'],
    ['#/training/thinking/game/4', 'Guided Game'],
    ['#/training/thinking/guided', 'Guided Reasoning'],
    ['#/training/openings-puzzles', 'Openings Puzzles'],
    ['#/training/openings-puzzles/London_System', 'Openings Puzzles'],
    ['#/training/openings-puzzles/London_System/opening', 'Openings Puzzles'],
    ['#/training/fork-families', 'Fork families'],
    ['#/training/fork-families/knight', 'Fork families'],
    ['#/training/fork-families/knight/1500-1700', 'Fork families'],
    ['#/training/thinking-guide', 'Thinking Guide'],
    ['#/training/thinking-guide/opening-readiness', 'Thinking Guide'],
    ['#/training/thinking-guide/active-middlegame', 'Thinking Guide'],
  ])('marks %s as %s in the Training sub-menu', (hash, section) => {
    window.location.hash = hash
    render(<App />)
    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Training' }).closest('li')!)
    const current = within(screen.getByRole('list', { name: 'Training' })).getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page')
    expect(current.map((link) => link.textContent)).toEqual([section])
    // A mode's page is titled with its own name.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(section)
  })

  it("opens Openings Puzzles from Puzzle Loop's old address", () => {
    window.location.hash = '#/training/thinking/loop'
    render(<App />)
    expect(window.location.hash).toBe('#/training/openings-puzzles')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Openings Puzzles$/)
    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Training' }).closest('li')!)
    expect(within(screen.getByRole('list', { name: 'Training' })).getByRole('link', { name: 'Openings Puzzles' }))
      .toHaveAttribute('aria-current', 'page')
  })

  it('opens the sections on the first tap of a touch screen and follows the link on the second', async () => {
    render(<App />)
    // Pages start fresh when the session check ends; wait for it so the page found below stays.
    await screen.findByRole('heading', { name: 'Connect your Lichess account' })
    const training = screen.getByRole('link', { name: 'Training' })

    fireEvent.pointerDown(training, { pointerType: 'touch' })
    fireEvent.click(training)
    expect(window.location.hash).toBe('')
    const sections = screen.getByRole('list', { name: 'Training' })

    // A tap elsewhere closes the sections.
    fireEvent.pointerDown(document.body, { pointerType: 'touch' })
    expect(screen.queryByRole('list', { name: 'Training' })).not.toBeInTheDocument()

    // With the sections open, a tap on a section follows it.
    fireEvent.pointerDown(training, { pointerType: 'touch' })
    fireEvent.click(training)
    expect(sections).not.toBeInTheDocument()
    const practice = within(screen.getByRole('list', { name: 'Training' })).getByRole('link', { name: 'Training Dashboard' })
    fireEvent.pointerDown(practice, { pointerType: 'touch' })
    fireEvent.click(practice)
    await waitFor(() => expect(window.location.hash).toBe('#/training/thinking'))
    expect(await screen.findByRole('link', { name: 'Open Guided Reasoning' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Training' })).not.toBeInTheDocument()

    // A second tap on an item whose sections are open follows the item's own link.
    window.location.hash = '#/games'
    await waitFor(() => expect(screen.getByRole('link', { name: 'Training' })).not.toHaveAttribute('aria-current'))
    fireEvent.pointerDown(training, { pointerType: 'touch' })
    fireEvent.click(training)
    fireEvent.pointerDown(training, { pointerType: 'touch' })
    fireEvent.click(training)
    await waitFor(() => expect(window.location.hash).toBe('#/training/thinking'))
  })

  it('lists sub-menus in place inside the compact navigation', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))

    expect(screen.getByRole('list', { name: 'Training' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Puzzles' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Training' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('toggles compact navigation and closes it after choosing a destination', async () => {
    render(<App />)

    const navigationToggle = screen.getByRole('button', { name: 'Open navigation' })
    expect(navigationToggle).toHaveAttribute('aria-expanded', 'false')
    expect(navigationToggle).toHaveAttribute('aria-controls', 'primary-navigation')

    fireEvent.click(navigationToggle)
    expect(navigationToggle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByRole('link', { name: 'Games' }))

    expect(await screen.findByRole('heading', { name: 'Games Dashboard' })).toBeInTheDocument()
    expect(navigationToggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('offers a fixed same-origin authorization form when Lichess is disconnected', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Connect your Lichess account' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Lichess account')).not.toBeInTheDocument()

    const connectButton = screen.getByRole('button', { name: 'Connect Lichess' })
    const form = connectButton.closest('form')

    expect(form).toHaveAttribute('method', 'post')
    expect(form).toHaveAttribute('action', '/api/lichess/authorize')
  })

  it('shows the connected Lichess account and ratings without exposing a token', async () => {
    const consoleError = vi.spyOn(console, 'error')
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }

      if (url === '/api/lichess/session') {
        return {
          ok: true,
          json: () => Promise.resolve({
            connected: true,
            account: {
              id: 'owner-id',
              username: 'ChessOwner',
              ratings: {
                bullet: 1801,
                blitz: 1765,
                rapid: 1902,
                classical: null,
                correspondence: 2020,
              },
              ratingsCheckedAt: '2026-12-17T12:00:00Z',
            },
          }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)

    expect(await screen.findByText('ChessOwner')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ChessOwner' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    expect(await screen.findByRole('heading', { name: 'ChessOwner' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    // Only the Rapid rating of each site, both in the one Ratings box.
    const lichess = await screen.findByRole('group', { name: 'Lichess Rapid rating' })
    expect(lichess).toHaveTextContent('LichessRapid1,902Updated')
    expect(within(lichess).getByRole('time')).toHaveAttribute('datetime', '2026-12-17T12:00:00Z')
    expect(screen.queryByText('1,801')).not.toBeInTheDocument()
    expect(screen.queryByText('1,765')).not.toBeInTheDocument()
    expect(screen.queryByText('Correspondence')).not.toBeInTheDocument()
    // The ratings and the cards are siblings with distinct keys.
    expect(consoleError.mock.calls.some((call) => String(call[0]).includes('same key'))).toBe(false)
    consoleError.mockRestore()
    expect(screen.queryByText(/token/i)).not.toBeInTheDocument()
  })

  it('logs out through the protected endpoint and returns to the disconnected state', async () => {
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return {
          ok: true,
          json: () => Promise.resolve({
            connected: true,
            account: {
              id: 'owner-id',
              username: 'ChessOwner',
              ratings: {
                bullet: 1801,
                blitz: 1765,
                rapid: 1902,
                classical: null,
                correspondence: 2020,
              },
              ratingsCheckedAt: '2026-12-17T12:00:00Z',
            },
          }),
        } as Response
      }
      if (url === '/api/lichess/logout') return { ok: true } as Response

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('heading', { name: 'Connect your Lichess account' })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/lichess/logout',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )
  })

  it('shows an actionable upstream failure and can retry the session check', async () => {
    let sessionRequests = 0
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        sessionRequests += 1
        if (sessionRequests === 1) return { ok: false, status: 503 } as Response
        return {
          ok: true,
          status: 200,
          json: () => Promise.resolve({ connected: false, account: null }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Lichess is temporarily unavailable' })).toBeInTheDocument()
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(await screen.findByRole('heading', { name: 'Lichess connection is unavailable' }))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Open Dashboard' }))
    expect(await screen.findByRole('heading', { name: 'Lichess is temporarily unavailable' }))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Connect your Lichess account' })).toBeInTheDocument()
    expect(sessionRequests).toBe(2)
  })

  it('turns a safe OAuth callback result into a visible message and cleans the URL', async () => {
    window.history.replaceState(null, '', '/?lichess=cancelled#/dashboard')

    render(<App />)

    expect(await screen.findByText('Lichess connection was cancelled. Nothing changed.')).toBeInTheDocument()
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(window.location.hash).toBe('#/dashboard')
  })

  it('rejects malformed account data instead of rendering it', async () => {
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return {
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            connected: true,
            account: {
              id: 'owner-id',
              username: 'ChessOwner',
              ratings: { bullet: Number.NaN, blitz: 1, rapid: 1, classical: 1, correspondence: 1 },
            },
          }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Lichess is temporarily unavailable' })).toBeInTheDocument()
    expect(screen.queryByText('ChessOwner')).not.toBeInTheDocument()
  })
  it('rejects account data without the time its ratings were read', async () => {
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)

      if (url === '/api/health') {
        return { ok: true, json: () => Promise.resolve({ status: 'ok' }) } as Response
      }
      if (url === '/api/lichess/session') {
        return {
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            connected: true,
            account: {
              id: 'owner-id',
              username: 'ChessOwner',
              ratings: { bullet: 1, blitz: 1, rapid: 1, classical: 1, correspondence: 1 },
              ratingsCheckedAt: 'yesterday',
            },
          }),
        } as Response
      }

      throw new Error(`Unexpected request: ${url}`)
    }))

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Lichess is temporarily unavailable' })).toBeInTheDocument()
    expect(screen.queryByText('ChessOwner')).not.toBeInTheDocument()
  })
})

function connectedSession() {
  return {
    connected: true,
    account: {
      id: 'owner-id',
      username: 'ChessOwner',
      ratings: {
        bullet: 1801,
        blitz: 1765,
        rapid: 1902,
        classical: null,
        correspondence: 2020,
      },
      ratingsCheckedAt: '2026-12-17T12:00:00Z',
    },
  }
}

function catalogCard(id: string, opponentName: string, playedAt: string) {
  return {
    id,
    source: 'lichess',
    playedAt,
    result: 'win',
    ownerColor: 'white',
    ownerRating: 1800,
    ownerRatingChange: null,
    opponent: {
      type: 'human',
      name: opponentName,
      rating: 1750,
      title: null,
      aiLevel: null,
    },
    speed: 'blitz',
    rated: true,
    variant: 'standard',
    timeControl: {
      initialSeconds: 300,
      incrementSeconds: 3,
      daysPerTurn: null,
      label: '5+3',
    },
    opening: { eco: 'C20', name: "King's Pawn Game" },
    moves: 34,
    analysis: { eligible: true, status: 'not_analyzed', myMoves: null, opponentMoves: null },
  }
}
