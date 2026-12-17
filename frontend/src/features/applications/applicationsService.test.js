import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../../services/api.js'
import {
  createApplicationFromJob,
  getApplications,
  updateApplicationStatus,
} from './applicationsService.js'

vi.mock('../../services/api.js', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

function envelope(data) {
  return { data: { success: true, message: 'OK', data } }
}

describe('applications API service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads applications and creates a draft from a job', async () => {
    api.get.mockResolvedValue(envelope({
      count: 1,
      summary: { total: 1 },
      results: [{ id: 3, company_name: 'Example', status: 'preparing' }],
    }))
    api.post.mockResolvedValue(envelope({ id: 3, status: 'preparing' }))

    await expect(getApplications({ status: 'preparing' })).resolves.toMatchObject({
      count: 1,
    })
    await expect(createApplicationFromJob(8, 9)).resolves.toMatchObject({
      status: 'preparing',
    })
    expect(api.post).toHaveBeenCalledWith('/applications/from-job/', {
      job_id: 8,
      resume_id: 9,
    })
  })

  it('requires explicit confirmation through the status endpoint', async () => {
    api.post.mockResolvedValue(envelope({ id: 3, status: 'applied' }))
    await expect(updateApplicationStatus(3, 'applied', true)).resolves.toMatchObject({
      status: 'applied',
    })
    expect(api.post).toHaveBeenCalledWith('/applications/3/status/', {
      status: 'applied',
      confirm_submission: true,
    })
  })
})
