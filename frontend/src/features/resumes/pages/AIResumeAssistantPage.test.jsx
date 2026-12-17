import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AIResumeAssistantPage from './AIResumeAssistantPage.jsx'
import { getResumes } from '../../../services/resumes.js'
import {
  analyzeJobDescription,
  generateTailoringSuggestions,
  getJobDescriptionAnalyses,
} from '../services/resumePhase7.js'

vi.mock('../../../services/resumes.js', () => ({
  getResumes: vi.fn(),
}))

vi.mock('../services/resumePhase7.js', () => ({
  acceptAllTailoringSuggestions: vi.fn(),
  acceptTailoringSuggestion: vi.fn(),
  analyzeJobDescription: vi.fn(),
  generateTailoringSuggestions: vi.fn(),
  getJobDescriptionAnalyses: vi.fn(),
  rejectTailoringSuggestion: vi.fn(),
}))

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  getResumes.mockResolvedValue([{ id: 8, title: 'Backend Resume' }])
  getJobDescriptionAnalyses.mockResolvedValue([])
})

describe('AI Resume Assistant page', () => {
  it('renders the job analysis workspace and resume selection', async () => {
    render(
      <MemoryRouter>
        <AIResumeAssistantPage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'Job & ATS Analysis' })).toBeTruthy()
    expect(screen.getByLabelText('Saved resume')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Analyze job description' })).toBeTruthy()
  })

  it('labels sample ATS and tailoring results and hides all acceptance actions', async () => {
    analyzeJobDescription.mockResolvedValueOnce({
      id: 0,
      extracted: { required_skills: ['python'] },
      match_result: {
        overall_score: 68,
        category_scores: { skills: 67 },
        methodology: { description: 'Fictional sample only.' },
      },
      mode: 'demo',
      response_type: 'sample',
    })
    const sampleSuggestions = [{
      id: 0,
      section: 'professional_summary',
      original_value: 'Fictional original.',
      proposed_value: 'Fictional suggestion.',
      rationale: 'Sample only.',
      status: 'pending',
    }]
    Object.defineProperties(sampleSuggestions, {
      mode: { value: 'demo' },
      response_type: { value: 'sample' },
    })
    generateTailoringSuggestions.mockResolvedValueOnce(sampleSuggestions)
    render(
      <MemoryRouter>
        <AIResumeAssistantPage />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Job & ATS Analysis' })
    fireEvent.change(screen.getByLabelText('Job description'), {
      target: { value: 'A fictional job description long enough to submit.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze job description' }))

    expect(await screen.findByText(/This fictional ATS result was not calculated/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Generate reviewable suggestions' }))

    expect(await screen.findByText(/Sample suggestion cannot be accepted/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Accept all shown changes' })).toBeNull()
  })
})
