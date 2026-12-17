import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../../../services/api.js'
import {
  acceptSuggestion,
  getAIProfileContext,
  getMemoryErrorMessage,
  getMemoryHistory,
  getMemoryStatus,
  getPendingSuggestions,
  rejectSuggestion,
  synchronizeMemory,
} from './aiMemory.js'

vi.mock('../../../services/api.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

function envelope(data) {
  return { data: { success: true, message: 'OK', data } }
}

describe('AI memory API service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the existing API client and unwraps approved context', async () => {
    const context = {
      metadata: { context_version: 3 },
      sections: { skills: [] },
    }
    api.get.mockResolvedValue(envelope(context))

    await expect(getAIProfileContext()).resolves.toEqual(context)
    expect(api.get).toHaveBeenCalledWith('/ai-memory/')
  })

  it('preserves the demo mode label without marking approved context as sample output', async () => {
    api.get.mockResolvedValue({
      data: {
        success: true,
        ai_mode: 'demo',
        message: 'Context.',
        data: {
          metadata: { approval_status: 'approved' },
          sections: { skills: [] },
        },
      },
    })

    const context = await getAIProfileContext()

    expect(context.ai_mode).toBe('demo')
    expect(context.response_type).toBeUndefined()
    expect(context.metadata.approval_status).toBe('approved')
  })

  it('rejects malformed backend envelopes instead of treating them as successful data', async () => {
    api.get.mockResolvedValue({
      data: { success: false, message: 'Unexpected response.' },
    })

    await expect(getAIProfileContext()).rejects.toThrow(
      'The AI memory service returned an unexpected profile context response.',
    )
  })

  it('loads status, history and suggestions from the backend paths', async () => {
    api.get
      .mockResolvedValueOnce(envelope({ sync_status: 'synced', needs_refresh: false }))
      .mockResolvedValueOnce(envelope([]))
      .mockResolvedValueOnce(envelope([]))

    await expect(getMemoryStatus()).resolves.toMatchObject({ sync_status: 'synced' })
    await expect(getMemoryHistory()).resolves.toEqual([])
    await expect(getPendingSuggestions()).resolves.toEqual([])
    expect(api.get.mock.calls).toEqual([
      ['/ai-memory/status/'],
      ['/ai-memory/history/'],
      ['/ai-memory/suggestions/'],
    ])
  })

  it('only treats a confirmed synchronization response as success', async () => {
    api.post.mockResolvedValue(
      envelope({ sync_status: 'synced', needs_refresh: false }),
    )

    await expect(synchronizeMemory()).resolves.toMatchObject({
      sync_status: 'synced',
      needs_refresh: false,
    })
    expect(api.post).toHaveBeenCalledWith('/ai-memory/sync/')

    api.post.mockResolvedValueOnce(
      envelope({ sync_status: 'pending', needs_refresh: true }),
    )
    await expect(synchronizeMemory()).rejects.toThrow(
      'The server has not confirmed that AI memory is synchronized.',
    )
  })

  it('submits explicit accept and reject actions', async () => {
    api.post.mockResolvedValue(envelope({ id: 12, confirmation_status: 'confirmed' }))

    await acceptSuggestion(12)
    await rejectSuggestion(14)

    expect(api.post.mock.calls).toEqual([
      ['/ai-memory/suggestions/12/accept/'],
      ['/ai-memory/suggestions/14/reject/'],
    ])
  })

  it('converts backend conflicts and network errors into readable messages', () => {
    expect(
      getMemoryErrorMessage({
        response: {
          data: {
            message: 'Request validation failed.',
            error: { details: { suggestion: 'Review a new suggestion.' } },
          },
        },
      }),
    ).toBe('Request validation failed. Review a new suggestion.')
    expect(getMemoryErrorMessage(new Error('offline'))).toMatch(/Check your connection/)
    expect(getMemoryErrorMessage({ code: 'ECONNABORTED' })).toMatch(/too long to respond/)
    expect(
      getMemoryErrorMessage({
        response: {
          status: 503,
          data: { message: 'Backend is temporarily unavailable.' },
        },
      }),
    ).toBe('Backend is temporarily unavailable.')
    expect(
      getMemoryErrorMessage({
        response: {
          status: 401,
          data: { message: 'Authentication credentials were not provided.' },
        },
      }),
    ).toBe('Your session has expired. Sign in again to continue.')
  })
})
