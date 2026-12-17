import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../../../services/api.js'
import {
  getAIProviderHealth,
  getResumeAssistantErrorMessage,
  requestResumeAI,
} from './aiResumeAssistant.js'

vi.mock('../../../services/api.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

const suggestion = {
  suggested_text: 'Builds reliable software.',
  rationale: 'Improves clarity without adding a claim.',
  needs_more_information: [],
}

describe('AI resume assistant service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses shared Axios and validates envelopes and structured results', async () => {
    api.post.mockResolvedValue({
      data: { success: true, message: 'Generated.', data: suggestion },
    })

    await expect(
      requestResumeAI('8', 'improve-summary', {
        source_text: 'Builds software.',
      }),
    ).resolves.toEqual(suggestion)

    expect(api.post).toHaveBeenCalledWith(
      '/ai/resume/improve-summary/',
      { resume_id: 8, source_text: 'Builds software.' },
      { timeout: 125000 },
    )
  })

  it('preserves the demo label without changing the structured response keys', async () => {
    api.post.mockResolvedValue({
      data: {
        success: true,
        mode: 'demo',
        response_type: 'sample',
        message: 'Sample only.',
        data: suggestion,
      },
    })

    const result = await requestResumeAI('8', 'improve-summary')

    expect(result.mode).toBe('demo')
    expect(result.response_type).toBe('sample')
    expect(Object.keys(result)).toEqual(Object.keys(suggestion))
  })

  it('rejects unknown feature names and malformed response envelopes', async () => {
    await expect(requestResumeAI('8', 'unknown')).rejects.toThrow(
      'Unknown resume AI feature.',
    )

    api.post.mockResolvedValueOnce({ data: { success: true, data: [] } })
    await expect(requestResumeAI('8', 'improve-summary')).rejects.toThrow(
      'The AI assistant returned an invalid response.',
    )

    api.post.mockResolvedValueOnce({ data: { data: suggestion } })
    await expect(requestResumeAI('8', 'improve-summary')).rejects.toThrow(
      'The AI assistant returned an unexpected response.',
    )
  })

  it('validates provider status and reports provider errors', async () => {
    api.get.mockResolvedValue({
      data: {
        success: true,
        message: 'Status.',
        data: {
          configured: true,
          status: 'available',
          provider: 'ollama',
          model: 'local-model',
          reachable: true,
          model_available: true,
        },
      },
    })
    await expect(getAIProviderHealth()).resolves.toMatchObject({
      configured: true,
      status: 'available',
    })

    expect(
      getResumeAssistantErrorMessage({
        response: { status: 429, data: { message: 'Rate limit reached.' } },
      }),
    ).toBe('Rate limit reached.')
    expect(getResumeAssistantErrorMessage({ code: 'ECONNABORTED' })).toContain(
      'took too long',
    )
    expect(getResumeAssistantErrorMessage({ code: 'INVALID_RESPONSE' })).toContain(
      'invalid response',
    )
    expect(getResumeAssistantErrorMessage({})).toContain('Could not reach')
    expect(
      getResumeAssistantErrorMessage({
        response: { status: 401 },
      }),
    ).toContain('session has expired')
  })
})
