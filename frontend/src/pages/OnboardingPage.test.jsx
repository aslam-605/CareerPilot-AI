import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../context/useAuth.js'
import {
  createProfileRecord,
  deleteProfileRecord,
  getOnboardingProgress,
  loadOnboardingData,
  updateGoals,
  updatePreferences,
  updateProfile,
  updateProfileRecord,
} from '../services/onboarding.js'
import OnboardingPage from './OnboardingPage.jsx'

vi.mock('../context/useAuth.js', () => ({ useAuth: vi.fn() }))
vi.mock('../services/onboarding.js', () => ({
  createProfileRecord: vi.fn(),
  deleteProfileRecord: vi.fn(),
  getOnboardingProgress: vi.fn(),
  loadOnboardingData: vi.fn(),
  updateGoals: vi.fn(),
  updatePreferences: vi.fn(),
  updateProfile: vi.fn(),
  updateProfileRecord: vi.fn(),
}))

const mockedUseAuth = vi.mocked(useAuth)

function profileData(overrides = {}) {
  return {
    profile: {
      id: 1,
      full_name: '',
      phone_number: '',
      date_of_birth: null,
      current_location: '',
      headline: '',
      professional_summary: '',
      linkedin_url: '',
      github_url: '',
      portfolio_url: '',
      is_fresher: false,
      no_certifications_yet: false,
    },
    education: [],
    skills: [],
    projects: [],
    experience: [],
    certifications: [],
    preferences: {
      preferred_job_roles: [],
      preferred_locations: [],
      preferred_work_mode: '',
      preferred_employment_type: '',
      expected_salary_min: null,
      expected_salary_max: null,
    },
    goals: {
      short_term_goal: '',
      long_term_goal: '',
      target_role: '',
      target_industry: '',
      target_completion_date: null,
    },
    progress: {
      completion_percentage: 0,
      onboarding_completed: false,
      completed_sections: [],
      missing_sections: [],
      sections: [],
    },
    ...overrides,
  }
}

function renderOnboarding() {
  return render(
    <MemoryRouter initialEntries={['/onboarding']}>
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/dashboard" element={<p>Dashboard destination</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function moveToHeadlineStep() {
  fireEvent.change(screen.getByLabelText(/Full name/), {
    target: { value: 'Taylor Example' },
  })
  fireEvent.change(screen.getByLabelText(/Current location/), {
    target: { value: 'Toronto' },
  })
  fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
  await screen.findByRole('heading', { name: 'Headline and summary' })
}

async function movePastHeadlineStep() {
  await moveToHeadlineStep()
  fireEvent.change(screen.getByLabelText(/Professional headline/), {
    target: { value: 'Software developer' },
  })
  fireEvent.change(screen.getByLabelText(/Professional summary/), {
    target: { value: 'I build reliable web applications.' },
  })
  fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
  await screen.findByRole('heading', { name: 'Education' })
}

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('scrollTo', vi.fn())
  mockedUseAuth.mockReturnValue({
    user: { email: 'person@example.com' },
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  })
  loadOnboardingData.mockResolvedValue(profileData())
  getOnboardingProgress.mockResolvedValue(profileData().progress)
  updateProfile.mockImplementation(async (values) => ({
    ...profileData().profile,
    ...values,
  }))
  updatePreferences.mockResolvedValue({})
  updateGoals.mockResolvedValue({})
  createProfileRecord.mockImplementation(async (collection, values) => ({
    id: 10,
    ...values,
  }))
})

describe('onboarding wizard', () => {
  it('renders each of the eight backend-mapped steps and saves through the APIs', async () => {
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })

    await movePastHeadlineStep()
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Skills' })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Projects' })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Work experience / internship' })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Certifications' })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Career preferences and goals' })
    fireEvent.click(screen.getByRole('button', { name: /save and finish/i }))

    expect(await screen.findByText('Dashboard destination')).toBeTruthy()
    expect(updateProfile).toHaveBeenCalledWith({
      full_name: 'Taylor Example',
      phone_number: '',
      date_of_birth: null,
      current_location: 'Toronto',
    })
    expect(updatePreferences).toHaveBeenCalledOnce()
    expect(updateGoals).toHaveBeenCalledOnce()
  })

  it('validates required fields and supports adding and removing education rows', async () => {
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })

    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    expect(await screen.findByText('Full name is required.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Personal information' })).toBeTruthy()

    await movePastHeadlineStep()
    fireEvent.click(screen.getByRole('button', { name: 'Add education' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add education' }))
    expect(screen.getByRole('heading', { name: 'Education 2' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove education 2' }))

    fireEvent.change(screen.getAllByLabelText(/Institution/)[0], {
      target: { value: 'North University' },
    })
    fireEvent.change(screen.getByLabelText(/Degree/), {
      target: { value: 'Bachelor of Science' },
    })
    fireEvent.change(screen.getByLabelText(/Field of study/), {
      target: { value: 'Computer Science' },
    })
    fireEvent.change(screen.getByLabelText(/Start date/), {
      target: { value: '2021-09-01' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))

    await screen.findByRole('heading', { name: 'Skills' })
    expect(createProfileRecord).toHaveBeenCalledWith(
      'education',
      expect.objectContaining({
        institution: 'North University',
        degree: 'Bachelor of Science',
        field_of_study: 'Computer Science',
        start_date: '2021-09-01',
      }),
    )
  })

  it('updates and deletes saved child records by their backend IDs', async () => {
    loadOnboardingData.mockResolvedValue(
      profileData({
        education: [
          {
            id: 21,
            institution: 'Old University',
            degree: 'Bachelor',
            field_of_study: 'History',
            start_date: '2020-09-01',
            end_date: null,
            currently_studying: false,
            grade: '',
            description: '',
          },
          {
            id: 22,
            institution: 'Second University',
            degree: 'Master',
            field_of_study: 'History',
            start_date: '2024-09-01',
            end_date: null,
            currently_studying: true,
            grade: '',
            description: '',
          },
        ],
      }),
    )
    updateProfileRecord.mockImplementation(async (collection, id, values) => ({
      id,
      ...values,
    }))
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })
    await movePastHeadlineStep()

    fireEvent.change(screen.getAllByLabelText(/Institution/)[0], {
      target: { value: 'Updated University' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remove education 2' }))
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))

    await screen.findByRole('heading', { name: 'Skills' })
    expect(updateProfileRecord).toHaveBeenCalledWith(
      'education',
      21,
      expect.objectContaining({ institution: 'Updated University' }),
    )
    expect(deleteProfileRecord).toHaveBeenCalledWith('education', 22)
  })

  it('restores saved profile and career preference values from the API', async () => {
    loadOnboardingData.mockResolvedValue(
      profileData({
        profile: {
          ...profileData().profile,
          full_name: 'Saved Taylor',
          current_location: 'Vancouver',
        },
        preferences: {
          ...profileData().preferences,
          preferred_job_roles: ['Product engineer', 'Developer'],
        },
      }),
    )
    renderOnboarding()

    expect((await screen.findByLabelText(/Full name/)).value).toBe('Saved Taylor')
    expect(screen.getByLabelText(/Current location/).value).toBe('Vancouver')
    await movePastHeadlineStep()
    for (const [current, next] of [
      ['Education', 'Skills'],
      ['Skills', 'Projects'],
      ['Projects', 'Work experience / internship'],
      ['Work experience / internship', 'Certifications'],
      ['Certifications', 'Career preferences and goals'],
    ]) {
      expect(screen.getByRole('heading', { name: current })).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
      await screen.findByRole('heading', { name: next })
    }
    expect(
      screen.getByLabelText(/Preferred job roles/).value,
    ).toBe('Product engineer\nDeveloper')
  })

  it('saves fresher and no-certification choices without inventing records', async () => {
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })
    await movePastHeadlineStep()
    for (const step of ['Education', 'Skills', 'Projects']) {
      expect(await screen.findByRole('heading', { name: step })).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    }
    await screen.findByRole('heading', { name: 'Work experience / internship' })
    fireEvent.click(
      screen.getByLabelText('I am a fresher / I do not have work experience yet'),
    )
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Certifications' })
    fireEvent.click(screen.getByLabelText('I do not have certifications yet'))
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))
    await screen.findByRole('heading', { name: 'Career preferences and goals' })

    expect(updateProfile).toHaveBeenCalledWith({ is_fresher: true })
    expect(updateProfile).toHaveBeenCalledWith({ no_certifications_yet: true })
    expect(createProfileRecord).not.toHaveBeenCalled()
  })

  it('refreshes the visible completion percentage from the backend after saving', async () => {
    getOnboardingProgress.mockResolvedValueOnce({
      completion_percentage: 25,
      onboarding_completed: false,
      completed_sections: ['Personal information', 'Headline and summary'],
      missing_sections: [],
      sections: [],
    })
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })
    fireEvent.change(screen.getByLabelText(/Full name/), {
      target: { value: 'Taylor Example' },
    })
    fireEvent.change(screen.getByLabelText(/Current location/), {
      target: { value: 'Toronto' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))

    await screen.findByRole('heading', { name: 'Headline and summary' })
    expect(await screen.findByText('25% complete')).toBeTruthy()
  })

  it('shows backend validation errors and stays on the current step', async () => {
    updateProfile.mockRejectedValueOnce({
      response: {
        data: {
          message: 'Request validation failed.',
          error: { details: { full_name: ['Name is not accepted.'] } },
        },
      },
    })
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })
    fireEvent.change(screen.getByLabelText(/Full name/), {
      target: { value: 'Taylor Example' },
    })
    fireEvent.change(screen.getByLabelText(/Current location/), {
      target: { value: 'Toronto' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save and continue/i }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Name is not accepted.',
    )
    expect(screen.getByRole('heading', { name: 'Personal information' })).toBeTruthy()
  })

  it('saves a draft and returns to the dashboard', async () => {
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })
    fireEvent.change(screen.getByLabelText(/Full name/), {
      target: { value: 'Taylor Example' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save and return later' }))

    expect(await screen.findByText('Dashboard destination')).toBeTruthy()
    expect(updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ full_name: 'Taylor Example' }),
    )
  })

  it('warns when an incomplete record cannot be stored before leaving', async () => {
    renderOnboarding()
    await screen.findByRole('heading', { name: 'Personal information' })
    await movePastHeadlineStep()
    fireEvent.click(screen.getByRole('button', { name: 'Add education' }))
    fireEvent.change(screen.getByLabelText(/Institution/), {
      target: { value: 'Unfinished University' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save and return later' }))

    expect(
      await screen.findByText(
        'Completed information was saved. Incomplete records are not stored yet.',
      ),
    ).toBeTruthy()
    expect(createProfileRecord).not.toHaveBeenCalled()
    expect(screen.queryByText('Dashboard destination')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Leave without those entries' }))
    expect(await screen.findByText('Dashboard destination')).toBeTruthy()
  })
})
