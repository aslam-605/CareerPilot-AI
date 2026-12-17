import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import api from '../services/api.js'
import ApiConnectionTest from './ApiConnectionTest.jsx'

vi.mock('../services/api.js', () => ({
  default: { get: vi.fn() },
  BACKEND_NOT_CONNECTED_MESSAGE:
    'Backend not connected yet. API features will be available after the backend is deployed.',
  isApiConfigured: true,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('API connection status', () => {
  it('explains that API features are unavailable without blocking the public UI', () => {
    render(<ApiConnectionTest configured={false} />)

    expect(screen.getByText('Backend not connected yet')).toBeTruthy()
    expect(
      screen.getByText(
        'The public site is available; sign-in and data features need the backend.',
      ),
    ).toBeTruthy()
    expect(api.get).not.toHaveBeenCalled()
  })

  it('reports the API unavailable instead of throwing on connection errors', async () => {
    api.get.mockRejectedValueOnce(new Error('Network unavailable'))
    render(<ApiConnectionTest />)

    expect(await screen.findByText('Disconnected')).toBeTruthy()
    expect(await screen.findByText('Network unavailable')).toBeTruthy()
  })
})
