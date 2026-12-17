import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getOnboardingProgress } from '../services/onboarding.js'
import OnboardingProgressCard from './OnboardingProgressCard.jsx'

vi.mock('../services/onboarding.js', () => ({
  getOnboardingProgress: vi.fn(),
}))

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  vi.clearAllMocks()
})

function renderCard() {
  return render(
    <MemoryRouter>
      <OnboardingProgressCard />
    </MemoryRouter>,
  )
}

describe('dashboard onboarding progress card', () => {
  it('shows backend completion and completed/incomplete sections', async () => {
    getOnboardingProgress.mockResolvedValue({
      completion_percentage: 40,
      onboarding_completed: false,
      completed_sections: ['Personal information', 'Education'],
      missing_sections: ['Skills', 'Projects'],
      sections: [],
    })
    renderCard()

    expect(await screen.findByText('40%')).toBeTruthy()
    expect(screen.getByText('Personal information')).toBeTruthy()
    expect(screen.getByText('Education')).toBeTruthy()
    expect(screen.getByText('Skills')).toBeTruthy()
    expect(screen.getByText('Projects')).toBeTruthy()
    expect(screen.getByRole('link', { name: /continue onboarding/i }).getAttribute('href'))
      .toBe('/onboarding')
  })

  it('offers editing after the backend marks onboarding complete', async () => {
    getOnboardingProgress.mockResolvedValue({
      completion_percentage: 100,
      onboarding_completed: true,
      completed_sections: ['All sections'],
      missing_sections: [],
      sections: [],
    })
    renderCard()

    expect(await screen.findByRole('link', { name: /edit your profile/i })).toBeTruthy()
    expect(screen.getByText('All profile sections are complete.')).toBeTruthy()
  })

  it('shows a retryable error when the API is unavailable', async () => {
    getOnboardingProgress.mockRejectedValue(new Error('Unavailable'))
    renderCard()

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
