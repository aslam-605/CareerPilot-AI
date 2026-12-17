import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../../../services/api.js'
import {
  acceptAllTailoringSuggestions,
  acceptTailoringSuggestion,
  analyzeJobDescription,
  generateTailoringSuggestions,
  rejectTailoringSuggestion,
} from './resumePhase7.js'

vi.mock('../../../services/api.js', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

function envelope(data) {
  return { data: { success: true, message: 'OK', data } }
}

describe('Phase 7 API service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('analyzes a job against an owned resume', async () => {
    api.post.mockResolvedValue(envelope({
      id: 3,
      match_result: { overall_score: 60 },
      extracted: { required_skills: ['python'] },
    }))

    await expect(analyzeJobDescription({
      resume_id: 8,
      title: 'Backend Engineer',
      company: 'Example',
      job_description: 'Required skills: Python.',
    })).resolves.toMatchObject({ id: 3 })
    expect(api.post).toHaveBeenCalledWith(
      '/ai/job-descriptions/analyze/',
      expect.objectContaining({ resume_id: 8 }),
    )
  })

  it('uses owned tailoring endpoints for generation and decisions', async () => {
    api.post
      .mockResolvedValueOnce(envelope([{ id: 4, status: 'pending' }]))
      .mockResolvedValueOnce(envelope({ id: 4, status: 'accepted' }))
      .mockResolvedValueOnce(envelope({ id: 4, status: 'rejected' }))
      .mockResolvedValueOnce(envelope([{ id: 4, status: 'accepted' }]))

    await generateTailoringSuggestions(8, 3)
    await acceptTailoringSuggestion(4)
    await rejectTailoringSuggestion(4)
    await acceptAllTailoringSuggestions(8, 3)

    expect(api.post.mock.calls).toEqual([
      ['/ai/resume/8/tailoring/suggestions/', { analysis_id: 3 }, { timeout: 125000 }],
      ['/ai/tailoring/suggestions/4/accept/'],
      ['/ai/tailoring/suggestions/4/reject/'],
      ['/ai/resume/8/tailoring/accept-all/', { analysis_id: 3 }],
    ])
  })
})
