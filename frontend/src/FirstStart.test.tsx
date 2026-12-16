import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from './test/render'
import { FirstStart } from './FirstStart'
import { requestBody, requestUrl, settle } from './test/fetchStub'

const CREATED = { profile: { displayName: 'Manuel', createdAt: '2026-12-16T09:00:00Z' } }

describe('FirstStart', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates the profile with the trimmed name and reports it', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      expect(requestUrl(input)).toBe('/api/profile')
      expect(init?.method).toBe('POST')
      expect(JSON.parse(requestBody(init))).toEqual({ displayName: 'Manuel' })
      return { ok: true, status: 201, json: () => Promise.resolve(CREATED) }
    }))
    vi.stubGlobal('fetch', fetchMock)
    const onCreated = vi.fn()

    render(<FirstStart suggestedName="" onCreated={onCreated} onExists={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'What should we call you?' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: '  Manuel ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(CREATED.profile))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fills in the suggested name', () => {
    render(<FirstStart suggestedName="ChessOwner" onCreated={vi.fn()} onExists={vi.fn()} />)

    expect(screen.getByLabelText('Your name')).toHaveValue('ChessOwner')
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
  })

  it('keeps Continue disabled for an empty, blank, or overlong name and sends nothing', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<FirstStart suggestedName="" onCreated={vi.fn()} onExists={vi.fn()} />)
    const field = screen.getByLabelText('Your name')
    const button = screen.getByRole('button', { name: 'Continue' })

    expect(button).toBeDisabled()
    fireEvent.change(field, { target: { value: '   ' } })
    expect(button).toBeDisabled()
    fireEvent.change(field, { target: { value: 'a'.repeat(41) } })
    expect(button).toBeDisabled()
    fireEvent.submit(field.closest('form') as HTMLFormElement)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says so when the name cannot be saved and lets the person try again', async () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => ({ ok: false, status: 503, json: () => Promise.resolve({}) }))))
    const onCreated = vi.fn()
    render(<FirstStart suggestedName="Manuel" onCreated={onCreated} onExists={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your name could not be saved. Please try again.')
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('reads the profile again when another tab created it first', async () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => ({ ok: false, status: 409, json: () => Promise.resolve({}) }))))
    const onExists = vi.fn()
    render(<FirstStart suggestedName="Manuel" onCreated={vi.fn()} onExists={onExists} />)

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => expect(onExists).toHaveBeenCalledTimes(1))
  })

  it('explains a name the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => ({ ok: false, status: 400, json: () => Promise.resolve({}) }))))
    render(<FirstStart suggestedName="Manuel" onCreated={vi.fn()} onExists={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Use 1 to 40 characters, without line breaks.')
  })
})
