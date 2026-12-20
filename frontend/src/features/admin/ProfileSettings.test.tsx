import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '../../test/render'
import { ProfileSettings } from './ProfileSettings'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import type { Profile } from '../accounts/profileApi'

const PROFILE: Profile = { displayName: 'alejandro121791', createdAt: '2026-12-16T09:00:00Z', lichessAccount: 'alestream' }

describe('ProfileSettings', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renames the profile with the trimmed name', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      expect(requestUrl(input)).toBe('/api/profile')
      expect(init?.method).toBe('PATCH')
      expect(JSON.parse(requestBody(init))).toEqual({ displayName: 'Alejandro' })
      return { ok: true, status: 200, json: () => Promise.resolve({ profile: { ...PROFILE, displayName: 'Alejandro' } }) }
    }))
    vi.stubGlobal('fetch', fetchMock)
    render(<ProfileSettings profile={PROFILE} connectedLichess={null} />)

    const save = screen.getByRole('button', { name: 'Save Name' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Alejandro ' } })
    fireEvent.click(save)

    expect(await screen.findByText('Name saved.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('says so when the name is refused or cannot be saved', async () => {
    let status = 400
    vi.stubGlobal('fetch', vi.fn(() => settle(() => ({ ok: false, status, json: () => Promise.resolve({}) }))))
    render(<ProfileSettings profile={PROFILE} connectedLichess={null} />)
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'New name' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save Name' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Use 1 to 40 characters, without line breaks.')

    status = 503
    fireEvent.click(screen.getByRole('button', { name: 'Save Name' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Your name could not be saved.'))
  })

  it('asks nothing while Lichess is connected as the profile\'s own account, or not connected', () => {
    const { rerender } = render(
      <ProfileSettings profile={PROFILE} connectedLichess={{ id: 'alestream', username: 'Alestream' }} />,
    )
    expect(screen.queryByRole('button', { name: /^Import from/ })).not.toBeInTheDocument()

    rerender(<ProfileSettings profile={PROFILE} connectedLichess={null} />)
    expect(screen.queryByRole('button', { name: /^Import from/ })).not.toBeInTheDocument()

    rerender(<ProfileSettings profile={{ ...PROFILE, lichessAccount: null }} connectedLichess={{ id: 'other', username: 'Other' }} />)
    expect(screen.queryByRole('button', { name: /^Import from/ })).not.toBeInTheDocument()
  })

  it('offers another connected Lichess account and switches to it when asked', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      expect(requestUrl(input)).toBe('/api/profile/lichess-account')
      expect(init?.method).toBe('POST')
      return { ok: true, status: 200, json: () => Promise.resolve({ profile: { ...PROFILE, lichessAccount: 'alejandro121791' } }) }
    }))
    vi.stubGlobal('fetch', fetchMock)
    render(<ProfileSettings profile={PROFILE} connectedLichess={{ id: 'alejandro121791', username: 'Alejandro121791' }} />)

    expect(screen.getByRole('heading', { name: 'You are connected to Lichess as Alejandro121791' })).toBeInTheDocument()
    expect(screen.getByText(/join your data only from alestream/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import from Alejandro121791 from now on' }))

    expect(await screen.findByText('Games you import from this Lichess account now join your data.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
