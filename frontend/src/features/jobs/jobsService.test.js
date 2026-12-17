import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../../services/api.js'
import {
  getSavedJobs,
  matchJob,
  saveJob,
  searchJobs,
} from './jobsService.js'

vi.mock('../../services/api.js', () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}))

function envelope(data) {
  return { data: { success: true, message: 'OK', data } }
}

describe('jobs API service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('uses actual jobs search and detail endpoints', async () => {
    api.get.mockResolvedValue(envelope({
      count: 1,
      results: [{ id: 3, title: 'Backend Engineer' }],
    }))

    await expect(searchJobs({ q: 'Backend', page: 1 })).resolves.toMatchObject({
      count: 1,
    })
    expect(api.get).toHaveBeenCalledWith('/jobs/', {
      params: { q: 'Backend', page: 1 },
    })
  })

  it('saves jobs and requests match analysis with resume selection', async () => {
    api.post
      .mockResolvedValueOnce(envelope({ id: 7, job: { id: 3 } }))
      .mockResolvedValueOnce(envelope({ id: 8, result: { overall_score: 72 } }))
    api.get.mockResolvedValue(envelope([]))

    await expect(saveJob(3, 9)).resolves.toMatchObject({ id: 7 })
    await expect(matchJob(3, 9)).resolves.toMatchObject({
      result: { overall_score: 72 },
    })
    await expect(getSavedJobs()).resolves.toEqual([])

    expect(api.post.mock.calls).toEqual([
      ['/jobs/3/save/', { resume_id: 9 }],
      ['/jobs/3/match/', { resume_id: 9 }],
    ])
  })
})
