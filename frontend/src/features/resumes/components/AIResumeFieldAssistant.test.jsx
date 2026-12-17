import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getResumeAssistantErrorMessage,
  requestResumeAI,
} from '../services/aiResumeAssistant.js'
import AIResumeFieldAssistant from './AIResumeFieldAssistant.jsx'

vi.mock('../services/aiResumeAssistant.js', () => ({
  getResumeAssistantErrorMessage: vi.fn((error) => error.message),
  requestResumeAI: vi.fn(),
}))

const result = {
  suggested_text: 'Builds reliable software.',
  rationale: 'Makes the statement clearer.',
  needs_more_information: [],
}

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  requestResumeAI.mockResolvedValue(result)
  getResumeAssistantErrorMessage.mockImplementation((error) => error.message)
})

describe('AI resume field assistant', () => {
  it('previews editable text and applies it only after explicit approval', async () => {
    const onApply = vi.fn()
    render(
      <AIResumeFieldAssistant
        mode="improve-summary"
        onApply={onApply}
        resumeId="8"
        sourceText="Builds software."
        target={{ section: 'professional_summary', field_name: 'professional_summary' }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Improve summary' }))

    expect(await screen.findByDisplayValue('Builds reliable software.')).toBeTruthy()
    expect(onApply).not.toHaveBeenCalled()
    expect(requestResumeAI).toHaveBeenCalledWith(
      '8',
      'improve-summary',
      { source_text: 'Builds software.' },
    )

    fireEvent.change(screen.getByLabelText('Edit suggestion before applying'), {
      target: { value: 'User-edited wording.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Accept into editor draft' }))

    expect(onApply).toHaveBeenCalledWith('User-edited wording.')
    expect(await screen.findByText(/Added to the editor draft/)).toBeTruthy()
  })

  it('prevents applying a suggestion after the editor text has changed', async () => {
    const onApply = vi.fn()
    const props = {
      mode: 'improve-summary',
      onApply,
      resumeId: '8',
      sourceText: 'Builds software.',
      target: {
        section: 'professional_summary',
        field_name: 'professional_summary',
        record_id: null,
      },
    }
    const view = render(<AIResumeFieldAssistant {...props} />)

    fireEvent.click(screen.getByRole('button', { name: 'Improve summary' }))
    await screen.findByDisplayValue('Builds reliable software.')
    view.rerender(
      <AIResumeFieldAssistant {...props} sourceText="Edited while suggestion was open." />,
    )

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'This field changed after generation. Generate a new suggestion before applying it.',
    )
    expect(screen.getByRole('button', { name: 'Accept into editor draft' }).disabled).toBe(true)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('labels demo samples and prevents applying them to the editor', async () => {
    const onApply = vi.fn()
    requestResumeAI.mockResolvedValueOnce({
      ...result,
      mode: 'demo',
      response_type: 'sample',
    })
    render(
      <AIResumeFieldAssistant
        mode="improve-summary"
        onApply={onApply}
        resumeId="8"
        sourceText="Private resume content."
        target={{ section: 'professional_summary', field_name: 'professional_summary' }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Improve summary' }))

    expect(await screen.findByText(/Demo sample/)).toBeTruthy()
    expect(screen.getByText('Your resume text was not used.')).toBeTruthy()
    expect(screen.getByLabelText('Edit suggestion before applying').disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Accept into editor draft' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Dismiss sample' })).toBeTruthy()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('displays provider errors and prevents duplicate in-flight requests', async () => {
    let resolveRequest
    requestResumeAI.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRequest = resolve
      }),
    )
    render(
      <AIResumeFieldAssistant
        mode="improve-summary"
        onApply={vi.fn()}
        resumeId="8"
        sourceText="Builds software."
        target={{ section: 'professional_summary', field_name: 'professional_summary' }}
      />,
    )

    const generateButton = screen.getByRole('button', { name: 'Improve summary' })
    fireEvent.click(generateButton)
    fireEvent.click(generateButton)
    expect(requestResumeAI).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status').textContent).toContain('Generating')

    resolveRequest(result)
    await waitFor(() => expect(screen.getByDisplayValue('Builds reliable software.')).toBeTruthy())

    requestResumeAI.mockRejectedValueOnce(new Error('Provider unavailable.'))
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Provider unavailable.',
    )
  })
})
