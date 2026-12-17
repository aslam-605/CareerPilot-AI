import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import CareerCoachPage from './CareerCoachPage.jsx'
import { getResumes } from '../../services/resumes.js'
import {
  getCoachOverview,
  getInterviewHistory,
  getLearningRoadmaps,
} from './coachService.js'

vi.mock('../../services/resumes.js', () => ({
  getResumes: vi.fn(),
}))

vi.mock('./coachService.js', () => ({
  askCareerCoach: vi.fn(),
  completeInterview: vi.fn(),
  generateApplicationAnswer: vi.fn(),
  generateInterviewQuestions: vi.fn(),
  generateLearningRoadmap: vi.fn(),
  getCoachOverview: vi.fn(),
  getInterviewHistory: vi.fn(),
  getLearningRoadmaps: vi.fn(),
  startMockInterview: vi.fn(),
  submitInterviewAnswer: vi.fn(),
  updateLearningProgress: vi.fn(),
}))

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  getResumes.mockResolvedValue([{ id: 8, title: 'Developer Resume' }])
  getCoachOverview.mockResolvedValue({
    profile_values: 12,
    skills: [{ name: 'Python' }],
  })
  getInterviewHistory.mockResolvedValue([])
  getLearningRoadmaps.mockResolvedValue([])
})

describe('Career Coach dashboard', () => {
  it('renders guidance, interview, roadmap and application tools', async () => {
    render(
      <MemoryRouter>
        <CareerCoachPage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'AI Career Coach' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Guidance' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Interview prep' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Learning roadmap' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Application answers' })).toBeTruthy()
  })
})
