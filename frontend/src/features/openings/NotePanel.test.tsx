import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NotePanel } from './NotePanel'
import { START_FEN } from './explorerRoutes'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url.replace(/\+/g, ' '))}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

const NOTE = { text: 'Black prepares ...d5.\nSecond line.', updatedAt: '2026-11-27T10:00:00Z' }

describe('NotePanel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads the note again on Try again after a failed read', async () => {
    let noteReads = 0
    stub((url) => {
      if (url.startsWith('/api/explorer/notes?')) {
        noteReads += 1
        return noteReads === 1 ? response({ error: 'notes_unavailable' }, 503) : response({ note: NOTE })
      }
      return undefined
    })
    renderWithRouter(<NotePanel fen={START_FEN} onEditingChange={vi.fn()} onSessionFailure={vi.fn()} />)

    const failure = await screen.findByText('The note could not be loaded.')
    fireEvent.click(within(failure.parentElement!).getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText(/Black prepares \.\.\.d5\./)).toBeInTheDocument()
    expect(screen.queryByText('The note could not be loaded.')).not.toBeInTheDocument()
  })

  it('edits the note, removes it with empty text, and offers to add one', async () => {
    let note: unknown = NOTE
    const requests = stub((url, init) => {
      if (url.startsWith('/api/explorer/notes') && init?.method === 'PUT') {
        const body = JSON.parse(requestBody(init)) as { text: string }
        note = body.text.trim() === '' ? null : { ...NOTE, text: body.text }
        return new Response(null, { status: 204 })
      }
      if (url.startsWith('/api/explorer/notes?')) return response({ note })
      return undefined
    })
    renderWithRouter(<NotePanel fen={START_FEN} onEditingChange={vi.fn()} onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Edit note' }))
    const editor = screen.getByLabelText('Your note')
    expect(editor).toHaveFocus()
    expect(editor).toHaveValue('Black prepares ...d5.\nSecond line.')
    fireEvent.change(editor, { target: { value: 'My own plan.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByText('My own plan.', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your note was saved.')
    expect(requests.some((request) => request.startsWith('PUT /api/explorer/notes'))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    fireEvent.change(screen.getByLabelText('Your note'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByText('No note for this position.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('The note was removed.')
    expect(screen.getByRole('button', { name: 'Add note' })).toBeInTheDocument()
  })

  it('confirms before deleting an own note and reports a failed save', async () => {
    let fail = false
    stub((url, init) => {
      if (url.startsWith('/api/explorer/notes') && init?.method === 'PUT') {
        return fail ? response({ error: 'training_unavailable' }, 503) : new Response(null, { status: 204 })
      }
      if (url.startsWith('/api/explorer/notes?')) return response({ note: {
        text: 'Mine', updatedAt: '2026-11-27T11:00:00Z',
      } })
      return undefined
    })
    renderWithRouter(<NotePanel fen={START_FEN} onEditingChange={vi.fn()} onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete note' }))
    const confirm = screen.getByRole('group', { name: 'Delete your note' })
    expect(within(confirm).getByRole('button', { name: 'Keep note' })).toHaveFocus()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep note' }))
    expect(screen.queryByRole('group', { name: 'Delete your note' })).not.toBeInTheDocument()

    fail = true
    fireEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByText('The note was not saved. Nothing has changed.')).toBeInTheDocument()
    expect(screen.getByLabelText('Your note')).toHaveValue('Mine')
  })

  it('reports a lost session to the app', async () => {
    const onSessionFailure = vi.fn()
    stub(() => response({ error: 'not_connected' }, 401))
    renderWithRouter(<NotePanel fen={START_FEN} onEditingChange={vi.fn()} onSessionFailure={onSessionFailure} />)

    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
