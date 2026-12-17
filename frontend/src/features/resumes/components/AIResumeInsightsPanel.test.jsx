import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getAIProviderHealth,
  requestResumeAI,
} from '../services/aiResumeAssistant.js'
import AIResumeInsightsPanel from './AIResumeInsightsPanel.jsx'

vi.mock('../services/aiResumeAssistant.js', () => ({
  getAIProviderHealth: vi.fn(),
  getResumeAssistantErrorMessage: vi.fn((error) => error.message),
  requestResumeAI: vi.fn(),
}))

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  getAIProviderHealth.mockResolvedValue({
    configured: true,
    status: 'available',
    provider: 'ollama',
  })
})

describe('AI resume insights panel', () => {
  it('keeps skills as unapproved suggestions and displays provider status', async () => {
    requestResumeAI.mockResolvedValueOnce({
      existing_skills: ['Python'],
      suggestions: [
        {
          skill_name: 'Django',
          category: 'framework',
          reason: 'Used in a listed project.',
          supporting_context: 'Portfolio API uses Django.',
        },
      ],
    })
    render(
      <AIResumeInsightsPanel
        disabled={false}
        onApplyFinding={vi.fn()}
        resumeId="12"
      />,
    )

    expect(await screen.findByText(/available \(ollama\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest technical skills' }))

    expect(await screen.findByText('Django')).toBeTruthy()
    expect(screen.getByText(/not verified and not added/)).toBeTruthy()
  })

  it('allows editing and explicitly saving or rejecting review findings', async () => {
    requestResumeAI.mockResolvedValueOnce({
      findings: [
        {
          section: 'professional_summary',
          field_name: 'professional_summary',
          record_id: null,
          priority: 'medium',
          issue: 'Could be clearer.',
          original_text: 'Builds software.',
          suggestion: 'Builds reliable software.',
          rationale: 'Improves clarity.',
          needs_more_information: [],
        },
        {
          section: 'education',
          field_name: '',
          record_id: null,
          priority: 'low',
          issue: 'Education dates are missing.',
          original_text: '',
          suggestion: '',
          rationale: 'Add dates if available.',
          needs_more_information: ['What were the education dates?'],
        },
      ],
      needs_more_information: [],
    })
    const onApplyFinding = vi.fn().mockResolvedValue()
    render(
      <AIResumeInsightsPanel
        disabled={false}
        onApplyFinding={onApplyFinding}
        resumeId="12"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Review saved resume' }))
    expect(await screen.findByText('Could be clearer.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Edit suggestion before saving'), {
      target: { value: 'User-approved wording.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Accept & save' }))

    expect(onApplyFinding).toHaveBeenCalledWith(
      expect.objectContaining({ field_name: 'professional_summary' }),
      'User-approved wording.',
    )
    expect(await screen.findByText('Suggestion accepted.')).toBeTruthy()
    expect(screen.getByText(/update the corresponding section manually/)).toBeTruthy()
  })

  it('labels demo findings and never offers to apply them', async () => {
    getAIProviderHealth.mockResolvedValueOnce({
      configured: true,
      status: 'demo',
      provider: 'demo',
      mode: 'demo',
      response_type: 'sample',
    })
    requestResumeAI.mockResolvedValueOnce({
      findings: [
        {
          section: 'professional_summary',
          field_name: 'professional_summary',
          record_id: null,
          priority: 'medium',
          issue: 'Fictional sample finding.',
          original_text: 'Fictional sample text.',
          suggestion: 'Fictional sample suggestion.',
          rationale: 'Sample only.',
          needs_more_information: [],
        },
      ],
      needs_more_information: [],
      mode: 'demo',
      response_type: 'sample',
    })
    const onApplyFinding = vi.fn()
    render(
      <AIResumeInsightsPanel
        disabled={false}
        onApplyFinding={onApplyFinding}
        resumeId="12"
      />,
    )

    expect(await screen.findByText(/Demo mode · Static sample responses only/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Review saved resume' }))

    expect(await screen.findByText(/cannot be applied to your resume/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Accept & save' })).toBeNull()
    expect(onApplyFinding).not.toHaveBeenCalled()
  })
})
