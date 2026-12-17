import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from './api.js'
import {
  createProfileRecord,
  deleteProfileRecord,
  getOnboardingProgress,
  loadOnboardingData,
  updateGoals,
  updatePreferences,
  updateProfile,
  updateProfileRecord,
} from './onboarding.js'

vi.mock('./api.js', () => ({
  default: {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn(),
  },
}))

function envelope(data) {
  return { data: { success: true, data } }
}

describe('onboarding API service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads the saved profile, all record collections and backend progress', async () => {
    const progress = {
      completion_percentage: 25,
      onboarding_completed: false,
      completed_sections: ['Personal information'],
      missing_sections: ['Skills'],
      sections: [],
    }
    const dataByPath = {
      '/profile/': { id: 8, full_name: 'Saved profile' },
      '/profile/education/': [{ id: 1 }],
      '/profile/experience/': [],
      '/profile/skills/': [{ id: 2 }],
      '/profile/projects/': [],
      '/profile/certifications/': [],
      '/profile/preferences/': { preferred_job_roles: ['Developer'] },
      '/profile/goals/': { target_role: 'Developer' },
      '/profile/onboarding-progress/': progress,
    }
    api.get.mockImplementation((path) => Promise.resolve(envelope(dataByPath[path])))

    const loaded = await loadOnboardingData()

    expect(api.get).toHaveBeenCalledTimes(9)
    expect(api.get).toHaveBeenCalledWith('/profile/')
    expect(api.get).toHaveBeenCalledWith('/profile/education/')
    expect(api.get).toHaveBeenCalledWith('/profile/experience/')
    expect(api.get).toHaveBeenCalledWith('/profile/skills/')
    expect(api.get).toHaveBeenCalledWith('/profile/projects/')
    expect(api.get).toHaveBeenCalledWith('/profile/certifications/')
    expect(api.get).toHaveBeenCalledWith('/profile/preferences/')
    expect(api.get).toHaveBeenCalledWith('/profile/goals/')
    expect(api.get).toHaveBeenCalledWith('/profile/onboarding-progress/')
    expect(loaded.profile.full_name).toBe('Saved profile')
    expect(loaded.skills).toEqual([{ id: 2 }])
    expect(loaded.progress).toBe(progress)
  })

  it('uses the existing Axios instance and unwraps profile writes', async () => {
    api.patch.mockImplementation((path) =>
      Promise.resolve(
        envelope(path === '/profile/education/12/' ? { id: 12 } : { id: 8 }),
      ),
    )
    api.post.mockResolvedValue(envelope({ id: 12 }))
    api.delete.mockResolvedValue({ status: 204 })

    await expect(updateProfile({ full_name: 'Taylor' })).resolves.toEqual({ id: 8 })
    await expect(updatePreferences({ preferred_job_roles: ['Developer'] }))
      .resolves.toEqual({ id: 8 })
    await expect(updateGoals({ target_role: 'Developer' })).resolves.toEqual({ id: 8 })
    await expect(createProfileRecord('education', { degree: 'Bachelor' }))
      .resolves.toEqual({ id: 12 })
    await expect(updateProfileRecord('education', 12, { degree: 'Master' }))
      .resolves.toEqual({ id: 12 })
    await expect(deleteProfileRecord('education', 12)).resolves.toBeUndefined()

    expect(api.patch).toHaveBeenNthCalledWith(1, '/profile/', { full_name: 'Taylor' })
    expect(api.patch).toHaveBeenNthCalledWith(2, '/profile/preferences/', {
      preferred_job_roles: ['Developer'],
    })
    expect(api.patch).toHaveBeenNthCalledWith(3, '/profile/goals/', {
      target_role: 'Developer',
    })
    expect(api.post).toHaveBeenCalledWith('/profile/education/', {
      degree: 'Bachelor',
    })
    expect(api.patch).toHaveBeenCalledWith('/profile/education/12/', {
      degree: 'Master',
    })
    expect(api.delete).toHaveBeenCalledWith('/profile/education/12/')
  })

  it('rejects malformed success envelopes instead of using fallback data', async () => {
    api.get.mockResolvedValue({ data: { success: true, data: {} } })
    await expect(getOnboardingProgress()).rejects.toThrow(
      'The profile service returned invalid onboarding progress.',
    )
  })
})
