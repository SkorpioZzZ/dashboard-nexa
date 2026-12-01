import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api.js'
import { useMail } from './useMail.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))

const message = {
  id: 'm1',
  sender: 'Camille Bernard',
  subject: 'Maquettes',
  preview: 'Bonjour',
  date: new Date().toISOString(),
  unread: true,
}

describe('useMail', () => {
  beforeEach(() => api.mockReset())

  it('stays in demo mode when Gmail is not connected', async () => {
    api.mockResolvedValueOnce({ configured: true, connected: false, email: null })
    const { result } = renderHook(() => useMail())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current).toMatchObject({ configured: true, connected: false, messages: [] })
    expect(api.mock.calls).toEqual([['/mail/status']])
  })

  it('loads and formats messages when connected', async () => {
    api
      .mockResolvedValueOnce({ configured: true, connected: true, email: 'a@gmail.test' })
      .mockResolvedValueOnce([message])
    const { result } = renderHook(() => useMail())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.connected).toBe(true)
    expect(result.current.messages[0]).toMatchObject({
      id: 'm1',
      sender: 'Camille Bernard',
      initials: 'CB',
      unread: true,
    })
  })

  it('falls back to demo mode and reports it when the connection expired', async () => {
    api
      .mockResolvedValueOnce({ configured: true, connected: true, email: 'a@gmail.test' })
      .mockRejectedValueOnce(new Error('La connexion Gmail a expiré. Reconnectez votre compte.'))
    const { result } = renderHook(() => useMail())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.connected).toBe(false)
    expect(result.current.error).toMatch(/expiré/)
  })

  it('does not break the page when the status request fails', async () => {
    api.mockRejectedValueOnce(new Error('Impossible de contacter le serveur.'))
    const { result } = renderHook(() => useMail())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current).toMatchObject({ connected: false, configured: false, error: '' })
  })

  it('disconnects', async () => {
    api
      .mockResolvedValueOnce({ configured: true, connected: true, email: 'a@gmail.test' })
      .mockResolvedValueOnce([message])
      .mockResolvedValueOnce(null)
    const { result } = renderHook(() => useMail())
    await waitFor(() => expect(result.current.connected).toBe(true))
    await act(() => result.current.disconnect())
    expect(api).toHaveBeenLastCalledWith('/mail', { method: 'DELETE' })
    expect(result.current).toMatchObject({ connected: false, messages: [] })
  })
})
