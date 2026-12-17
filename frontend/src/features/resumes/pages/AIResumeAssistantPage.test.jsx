import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AIResumeAssistantPage from './AIResumeAssistantPage.jsx'
import { getResumes } from '../../../services/resumes.js'
import {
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
})
