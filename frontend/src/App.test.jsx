import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from './context/useAuth.js'
import {
  getOnboardingProgress,
  loadOnboardingData,
} from './services/onboarding.js'
import App from './App.jsx'

vi.mock('./context/useAuth.js', () => ({ useAuth: vi.fn() }))
vi.mock('./components/ApiConnectionTest.jsx', () => ({
  default: () => <div>API status</div>,
}))
vi.mock('./pages/OnboardingPage.jsx', () => ({
  default: () => <div>Onboarding route content</div>,
}))
vi.mock('./features/personalization/pages/AIMemoryPage.jsx', () => ({
  default: () => <div>AI Memory route content</div>,
}))
vi.mock('./features/resumes/pages/ResumeStudioPage.jsx', () => ({
  default: () => <div>Resume Studio route content</div>,
}))
vi.mock('./features/resumes/pages/ResumeEditorPage.jsx', () => ({
  default: () => <div>Resume editor route content</div>,
}))
vi.mock('./services/onboarding.js', () => ({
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

function savedData() {
  return {
    profile: {
      id: 1,
      full_name: 'Saved profile',
      phone_number: '',
      date_of_birth: null,
      current_location: 'Toronto',
      headline: '',
      professional_summary: '',
      linkedin_url: '',
      github_url: '',
      portfolio_url: '',
      is_fresher: false,
      no_certifications_yet: false,
    },
    education: [],
    experience: [],
    skills: [],
    projects: [],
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
      completion_percentage: 15,
      onboarding_completed: false,
      completed_sections: ['Personal information'],
      missing_sections: [],
      sections: [],
    },
  }
}

function renderApp(path = '/onboarding') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('scrollTo', vi.fn())
  getOnboardingProgress.mockResolvedValue(savedData().progress)
  loadOnboardingData.mockResolvedValue(savedData())
})

describe('onboarding route protection', () => {
  it('redirects an unauthenticated visitor to login without requesting profile data', async () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })
    renderApp()

    expect(await screen.findByRole('heading', { name: 'Sign in to your account' }))
      .toBeTruthy()
    expect(loadOnboardingData).not.toHaveBeenCalled()
  })

  it('renders onboarding for an authenticated visitor', async () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'person@example.com' },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })
    renderApp()

    expect(await screen.findByText('Onboarding route content')).toBeTruthy()
    expect(screen.getByText('person@example.com')).toBeTruthy()
  })
})

describe('AI Memory route protection', () => {
  it('redirects an unauthenticated visitor to login', async () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })
    renderApp('/ai-memory')

    expect(await screen.findByRole('heading', { name: 'Sign in to your account' }))
      .toBeTruthy()
    expect(screen.queryByText('AI Memory route content')).toBeNull()
  })

  it('shows AI Memory to authenticated visitors and includes its navigation item', async () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'person@example.com' },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })
    renderApp('/ai-memory')

    expect(await screen.findByText('AI Memory route content')).toBeTruthy()
    expect(screen.getByRole('link', { name: /AI Memory/ })).toBeTruthy()
  })
})

describe('Resume Studio route protection', () => {
  it('redirects unauthenticated visitors to login', async () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })
    renderApp('/resume-studio')

    expect(await screen.findByRole('heading', { name: 'Sign in to your account' }))
      .toBeTruthy()
    expect(screen.queryByText('Resume Studio route content')).toBeNull()
  })

  it('renders the dashboard and protected editor route for authenticated users', async () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'person@example.com' },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })
    renderApp('/resume-studio/14/edit')

    expect(await screen.findByText('Resume editor route content')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Resume Studio/ })).toBeTruthy()
  })
})
