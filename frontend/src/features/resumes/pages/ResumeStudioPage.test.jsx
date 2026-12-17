import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createResume,
  deleteResume,
  duplicateResume,
  getResume,
  getResumeErrorMessage,
  getResumes,
} from '../../../services/resumes.js'
import ResumeStudioPage from './ResumeStudioPage.jsx'

vi.mock('../../../services/resumes.js', () => ({
  createResume: vi.fn(),
  deleteResume: vi.fn(),
  duplicateResume: vi.fn(),
  getResume: vi.fn(),
  getResumeErrorMessage: vi.fn((error) => error.message),
  getResumes: vi.fn(),
}))

function resume(overrides = {}) {
  return {
    id: 8,
    title: 'Developer Resume',
    template: 'modern',
    full_name: 'Taylor Example',
    professional_title: 'Software developer',
    email: 'taylor@example.com',
    professional_summary: 'Builds dependable web applications.',
    education: [{ id: 3 }],
    experience: [],
    projects: [{ id: 4 }],
    skills: [{ id: 5 }],
    certifications: [],
    custom_sections: [],
    updated_at: '2026-12-10T12:00:00Z',
    ...overrides,
  }
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/resume-studio']}>
      <Routes>
        <Route path="/resume-studio" element={<ResumeStudioPage />} />
        <Route path="/resume-studio/:resumeId/edit" element={<p>Editor route</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  getResumes.mockResolvedValue([])
  getResume.mockResolvedValue(resume())
})

describe('Resume Studio dashboard', () => {
  it('loads real resume cards with template, completion, and saved timestamp', async () => {
    getResumes.mockResolvedValue([resume()])
    renderDashboard()

    expect(await screen.findByRole('heading', { name: 'Developer Resume' })).toBeTruthy()
    expect(screen.getByText('modern')).toBeTruthy()
    expect(screen.getByText('Content completeness')).toBeTruthy()
    expect(screen.getByText('Saved')).toBeTruthy()
    expect(getResume).toHaveBeenCalledWith(8)
  })

  it('shows an empty state and opens the create form', async () => {
    renderDashboard()
    expect(await screen.findByText('Your resume workspace is ready')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Create your first resume' }))
    expect(screen.getByLabelText('Resume title')).toBeTruthy()
  })

  it('creates a resume through the service and opens its editor', async () => {
    createResume.mockResolvedValue({ id: 22 })
    renderDashboard()
    await screen.findByText('Your resume workspace is ready')
    fireEvent.click(screen.getByRole('button', { name: 'Create your first resume' }))
    fireEvent.change(screen.getByLabelText('Resume title'), {
      target: { value: 'New career resume' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create', exact: true }))

    expect(await screen.findByText('Editor route')).toBeTruthy()
    expect(createResume).toHaveBeenCalledWith({
      title: 'New career resume',
      template: 'professional',
    })
  })

  it('duplicates and deletes with confirmation, refreshing displayed records', async () => {
    const confirm = vi.fn(() => true)
    vi.stubGlobal('confirm', confirm)
    getResume.mockImplementation((id) =>
      Promise.resolve(
        resume(id === 9 ? { id: 9, title: 'Developer Resume (copy)' } : {}),
      ),
    )
    getResumes
      .mockResolvedValueOnce([resume()])
      .mockResolvedValueOnce([resume(), resume({ id: 9, title: 'Developer Resume (copy)' })])
    duplicateResume.mockResolvedValue({ id: 9, title: 'Developer Resume (copy)' })
    deleteResume.mockResolvedValue()
    renderDashboard()
    await screen.findByRole('heading', { name: 'Developer Resume' })

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Developer Resume' }))
    expect(await screen.findByRole('heading', { name: 'Developer Resume (copy)' })).toBeTruthy()
    expect(duplicateResume).toHaveBeenCalledWith(8)

    fireEvent.click(screen.getByRole('button', { name: 'Delete Developer Resume' }))
    await waitFor(() => expect(deleteResume).toHaveBeenCalledWith(8))
    expect(confirm).toHaveBeenCalledOnce()
  })

  it('shows an API error and offers recovery without pretending the list loaded', async () => {
    getResumes.mockRejectedValueOnce(new Error('Backend is unavailable.'))
    getResumeErrorMessage.mockReturnValue('Backend is unavailable.')
    renderDashboard()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Backend is unavailable.',
    )
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(await screen.findByText('Resumes could not be loaded')).toBeTruthy()
    expect(screen.getByLabelText('Resume overview').textContent).toContain('Unavailable')
    expect(screen.queryByText('Your resume workspace is ready')).toBeNull()
  })
})
