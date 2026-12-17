import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addCertification,
  addCustomSection,
  addEducation,
  addExperience,
  addProject,
  addSkill,
  createResumeVersion,
  deleteEducation,
  getResume,
  getResumeErrorMessage,
  getResumeVersion,
  getResumeVersions,
  importProfile,
  updateEducation,
  updateResume,
} from '../../../services/resumes.js'
import { requestResumeAI } from '../services/aiResumeAssistant.js'
import ResumeEditorPage from './ResumeEditorPage.jsx'

vi.mock('../../../services/resumes.js', () => ({
  addCertification: vi.fn(),
  addCustomSection: vi.fn(),
  addEducation: vi.fn(),
  addExperience: vi.fn(),
  addProject: vi.fn(),
  addSkill: vi.fn(),
  deleteCertification: vi.fn(),
  deleteCustomSection: vi.fn(),
  deleteEducation: vi.fn(),
  deleteExperience: vi.fn(),
  deleteProject: vi.fn(),
  deleteSkill: vi.fn(),
  downloadResumeDocx: vi.fn(),
  downloadResumePdf: vi.fn(),
  createResumeVersion: vi.fn(),
  getResume: vi.fn(),
  getResumeErrorMessage: vi.fn((error) => error.message),
  getResumeVersion: vi.fn(),
  getResumeVersions: vi.fn(),
  importProfile: vi.fn(),
  restoreResumeVersion: vi.fn(),
  setPrimaryResume: vi.fn(),
  updateCertification: vi.fn(),
  updateCustomSection: vi.fn(),
  updateEducation: vi.fn(),
  updateExperience: vi.fn(),
  updateProject: vi.fn(),
  updateResume: vi.fn(),
  updateSkill: vi.fn(),
}))

vi.mock('../services/aiResumeAssistant.js', () => ({
  getAIProviderHealth: vi.fn().mockResolvedValue({
    configured: true,
    status: 'available',
    provider: 'ollama',
  }),
  getResumeAssistantErrorMessage: vi.fn((error) => error.message),
  requestResumeAI: vi.fn(),
}))

vi.mock('../../personalization/services/aiMemory.js', () => ({
  getAIProfileContext: vi.fn().mockResolvedValue({
    metadata: { approval_status: 'approved' },
    sections: {
      personal_information: { full_name: 'Taylor Example' },
      professional_summary: { headline: 'Software developer' },
    },
  }),
}))

const initialResume = {
  id: 8,
  title: 'Developer Resume',
  template: 'modern',
  full_name: 'Taylor Example',
  professional_title: 'Software developer',
  email: 'taylor@example.com',
  phone: '555-0100',
  location: 'Toronto',
  linkedin_url: '',
  github_url: '',
  portfolio_url: '',
  professional_summary: 'Builds reliable software.',
  profile_imported_at: null,
  education: [],
  experience: [],
  projects: [],
  skills: [],
  certifications: [],
  custom_sections: [],
}

function renderEditor() {
  return render(
    <MemoryRouter initialEntries={['/resume-studio/8/edit']}>
      <Routes>
        <Route path="/resume-studio/:resumeId/edit" element={<ResumeEditorPage />} />
        <Route path="/resume-studio" element={<p>Resume dashboard</p>} />
      </Routes>
      <Link to="/resume-studio">Dashboard link</Link>
    </MemoryRouter>,
  )
}

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  getResume.mockResolvedValue({ ...initialResume })
  getResumeErrorMessage.mockImplementation((error) => error.message)
  updateResume.mockImplementation(async (_id, values) => ({
    ...initialResume,
    ...values,
  }))
  addEducation.mockImplementation(async (_id, values) => ({ id: 31, ...values }))
  addExperience.mockImplementation(async (_id, values) => ({ id: 32, ...values }))
  addProject.mockImplementation(async (_id, values) => ({ id: 33, ...values }))
  addSkill.mockImplementation(async (_id, values) => ({ id: 34, ...values }))
  addCertification.mockImplementation(async (_id, values) => ({ id: 35, ...values }))
  addCustomSection.mockImplementation(async (_id, values) => ({ id: 36, ...values }))
  updateEducation.mockImplementation(async (_resumeId, _recordId, values) => ({
    id: 21,
    ...values,
  }))
  deleteEducation.mockResolvedValue()
  getResumeVersions.mockResolvedValue([])
  createResumeVersion.mockResolvedValue({
    id: 50,
    version_number: 1,
    source: 'manual_save',
    created_at: '2026-12-10T12:00:00Z',
  })
  getResumeVersion.mockResolvedValue({
    id: 50,
    version_number: 1,
    source: 'manual_save',
    created_at: '2026-12-10T12:00:00Z',
    content_snapshot: { resume: { title: 'Developer Resume' } },
  })
  requestResumeAI.mockImplementation((_id, mode) => {
    if (mode === 'rewrite-bullets') {
      return Promise.resolve({
        alternatives: ['Improved wording.'],
        needs_more_information: [],
      })
    }
    if (mode === 'generate-project-description') {
      return Promise.resolve({
        suggested_text: 'Describes the provided project facts.',
        rationale: 'Uses provided facts.',
        needs_more_information: [],
      })
    }
    return Promise.resolve({
      suggested_text: 'Builds dependable software.',
      rationale: 'Uses concise wording.',
      needs_more_information: [],
    })
  })
})

describe('Resume editor', () => {
  it('loads saved personal information and resume sections from the API', async () => {
    renderEditor()

    expect(await screen.findByRole('heading', { name: 'Developer Resume' })).toBeTruthy()
    expect(screen.getByLabelText('Full name').value).toBe('Taylor Example')
    expect(screen.getByLabelText('Professional summary').value).toBe(
      'Builds reliable software.',
    )
    expect(screen.getByRole('heading', { name: 'Education' })).toBeTruthy()
    expect(getResume).toHaveBeenCalledWith('8')
  })

  it('saves resume fields only after API confirmation and retains failed input', async () => {
    renderEditor()
    await screen.findByLabelText('Full name')
    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Taylor Updated' },
    })
    updateResume.mockRejectedValueOnce(new Error('Save failed.'))
    fireEvent.click(screen.getByRole('button', { name: 'Save personal information' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Save failed.')
    expect(screen.getByLabelText('Full name').value).toBe('Taylor Updated')

    updateResume.mockResolvedValueOnce({
      ...initialResume,
      full_name: 'Taylor Updated',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save personal information' }))
    expect(await screen.findByText('Your resume changes were saved.')).toBeTruthy()
    expect(updateResume).toHaveBeenLastCalledWith(
      '8',
      expect.objectContaining({ full_name: 'Taylor Updated' }),
    )
  })

  it('requires review and an explicit save before persisting AI text', async () => {
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })
    fireEvent.click(screen.getByRole('button', { name: 'Improve summary' }))

    expect(await screen.findByDisplayValue('Builds dependable software.')).toBeTruthy()
    expect(updateResume).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Accept into editor draft' }))
    expect(screen.getByLabelText('Professional summary').value).toBe(
      'Builds dependable software.',
    )
    expect(updateResume).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Save summary' }))
    await waitFor(() =>
      expect(updateResume).toHaveBeenCalledWith(
        '8',
        expect.objectContaining({
          professional_summary: 'Builds dependable software.',
        }),
      ),
    )
  })

  it('targets persisted experience and project fields with their owning record IDs', async () => {
    getResume.mockResolvedValueOnce({
      ...initialResume,
      experience: [
        {
          id: 61,
          company: 'Example Labs',
          job_title: 'Developer',
          responsibilities: 'Maintained application services.',
          achievements: 'Improved deployment time.',
        },
      ],
      projects: [
        {
          id: 72,
          project_name: 'Portfolio API',
          description: 'Built an API.',
          technologies: ['Django'],
        },
      ],
    })
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })

    const buttons = screen.getAllByRole('button', { name: 'Improve bullet points' })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0])
    fireEvent.click(buttons[1])
    fireEvent.click(screen.getByRole('button', { name: 'Generate project description' }))

    await waitFor(() => expect(requestResumeAI).toHaveBeenCalledTimes(3))
    expect(requestResumeAI).toHaveBeenNthCalledWith(
      1,
      '8',
      'rewrite-bullets',
      expect.objectContaining({
        section: 'experience',
        field_name: 'responsibilities',
        record_id: 61,
        source_text: 'Maintained application services.',
      }),
    )
    expect(requestResumeAI).toHaveBeenNthCalledWith(
      2,
      '8',
      'rewrite-bullets',
      expect.objectContaining({
        section: 'experience',
        field_name: 'achievements',
        record_id: 61,
        source_text: 'Improved deployment time.',
      }),
    )
    expect(requestResumeAI).toHaveBeenNthCalledWith(
      3,
      '8',
      'generate-project-description',
      expect.objectContaining({
        record_id: 72,
      }),
    )
  })

  it('adds an education record and validates date ranges before requests', async () => {
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })
    fireEvent.click(screen.getByRole('button', { name: 'Add Education' }))
    fireEvent.change(screen.getByLabelText('Institution'), {
      target: { value: 'North University' },
    })
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2024-01-01' },
    })
    fireEvent.change(screen.getByLabelText('End date'), {
      target: { value: '2023-01-01' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Education' }).at(-1))
    expect(await screen.findByText('End date must be on or after the start date.')).toBeTruthy()
    expect(addEducation).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('End date'), {
      target: { value: '2025-01-01' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Education' }).at(-1))
    await waitFor(() =>
      expect(addEducation).toHaveBeenCalledWith(
        '8',
        expect.objectContaining({
          institution: 'North University',
          start_date: '2024-01-01',
          end_date: '2025-01-01',
        }),
      ),
    )
  })

  it('sends null for an unset optional date field', async () => {
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })
    fireEvent.click(screen.getByRole('button', { name: 'Add Education' }))
    fireEvent.change(screen.getByLabelText('Institution'), {
      target: { value: 'North University' },
    })
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2024-01-01' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Education' }).at(-1))

    await waitFor(() =>
      expect(addEducation).toHaveBeenCalledWith(
        '8',
        expect.objectContaining({
          start_date: '2024-01-01',
          end_date: null,
        }),
      ),
    )
  })

  it('creates experience, project, skill, certification, and custom-section records', async () => {
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })

    const additions = [
      ['Experience', 'Company', 'Example Labs', addExperience],
      ['Projects', 'Project name', 'Portfolio API', addProject],
      ['Skills', 'Skill', 'Python', addSkill],
      ['Certifications', 'Certification name', 'Cloud Fundamentals', addCertification],
      ['Additional sections', 'Section type (short identifier)', 'publications', addCustomSection],
    ]

    for (const [sectionTitle, fieldLabel, value, service] of additions) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${sectionTitle}` }))
      fireEvent.change(screen.getByLabelText(fieldLabel), { target: { value } })
      if (sectionTitle === 'Additional sections') {
        fireEvent.change(screen.getByLabelText('Section title'), {
          target: { value: 'Publications' },
        })
      }
      const buttons = screen.getAllByRole('button', { name: `Add ${sectionTitle}` })
      fireEvent.click(buttons[buttons.length - 1])
      await waitFor(() => expect(service).toHaveBeenCalled())
    }

    expect(addExperience).toHaveBeenCalledWith(
      '8',
      expect.objectContaining({ company: 'Example Labs' }),
    )
    expect(addProject).toHaveBeenCalledWith(
      '8',
      expect.objectContaining({ project_name: 'Portfolio API' }),
    )
    expect(addSkill).toHaveBeenCalledWith(
      '8',
      expect.objectContaining({ skill_name: 'Python' }),
    )
    expect(addCertification).toHaveBeenCalledWith(
      '8',
      expect.objectContaining({ certification_name: 'Cloud Fundamentals' }),
    )
    expect(addCustomSection).toHaveBeenCalledWith(
      '8',
      expect.objectContaining({ section_type: 'publications', title: 'Publications' }),
    )
  }, 10000)

  it('updates and deletes a saved education record', async () => {
    getResume.mockResolvedValueOnce({
      ...initialResume,
      education: [{ id: 21, institution: 'Old University', display_order: 0 }],
    })
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderEditor()
    await screen.findByLabelText('Institution')

    fireEvent.change(screen.getByLabelText('Institution'), {
      target: { value: 'New University' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() =>
      expect(updateEducation).toHaveBeenCalledWith(
        '8',
        21,
        expect.objectContaining({ institution: 'New University' }),
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete Education 1' }))
    await waitFor(() => expect(deleteEducation).toHaveBeenCalledWith('8', 21))
  })

  it('requires explicit replace confirmation before importing profile data', async () => {
    importProfile.mockResolvedValue({
      mode: 'replace',
      imported: { education: 1, experience: 0, projects: 0, skills: 0, certifications: 0 },
    })
    getResume
      .mockResolvedValueOnce({ ...initialResume })
      .mockResolvedValueOnce({
        ...initialResume,
        full_name: 'Imported Name',
        education: [{ id: 10, institution: 'North University' }],
      })
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })
    fireEvent.change(screen.getByLabelText('Import mode'), {
      target: { value: 'replace' },
    })
    const importButton = screen.getByRole('button', { name: 'Import profile' })
    expect(importButton.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/I understand existing resume content/))
    fireEvent.click(importButton)

    await waitFor(() =>
      expect(importProfile).toHaveBeenCalledWith('8', {
        mode: 'replace',
        confirm_replace: true,
      }),
    )
    expect((await screen.findByLabelText('Full name')).value).toBe('Imported Name')
    expect(await screen.findByText(/1 profile records copied/)).toBeTruthy()
  })

  it('displays read-only version information when fetched and handles invalid resume IDs', async () => {
    getResume.mockRejectedValueOnce(new Error('This resume could not be found.'))
    getResumeErrorMessage.mockReturnValue('This resume could not be found.')
    renderEditor()

    expect(await screen.findByRole('heading', { name: 'Resume unavailable' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to My Resumes' })).toBeTruthy()
  })

  it('creates and inspects version snapshots as read-only history', async () => {
    getResumeVersions.mockResolvedValue([
      {
        id: 50,
        version_number: 1,
        source: 'manual_save',
        created_at: '2026-12-10T12:00:00Z',
      },
    ])
    renderEditor()
    await screen.findByRole('heading', { name: 'Developer Resume' })

    fireEvent.click(screen.getByRole('button', { name: 'Save snapshot' }))
    await waitFor(() => expect(createResumeVersion).toHaveBeenCalledWith('8'))
    fireEvent.click(screen.getByRole('button', { name: 'View history' }))
    expect(await screen.findByText('Version 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }))
    expect(await screen.findByText('Version 1 snapshot')).toBeTruthy()
    expect(screen.getByText(/"title": "Developer Resume"/)).toBeTruthy()
  })

  it('warns before navigation when personal information is unsaved', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    renderEditor()
    await screen.findByLabelText('Full name')
    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Unsaved name' },
    })

    fireEvent.click(screen.getByRole('link', { name: 'Dashboard link' }))
    expect(await screen.findByLabelText('Full name')).toBeTruthy()
    expect(confirm).toHaveBeenCalledWith(
      'You have unsaved resume changes. Leave without saving?',
    )
  })
})
