import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from './api.js'
import {
  addCustomSection,
  addEducation,
  addResumeSection,
  createResume,
  createResumeVersion,
  deleteExperience,
  deleteResume,
  duplicateResume,
  getResume,
  getResumeErrorMessage,
  getResumeVersion,
  getResumeVersions,
  getResumes,
  downloadResumePdf,
  downloadResumeDocx,
  importProfile,
  restoreResumeVersion,
  setPrimaryResume,
  updateResume,
  updateSkill,
} from './resumes.js'

vi.mock('./api.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

function envelope(data) {
  return { data: { success: true, message: 'OK', data } }
}

describe('resume API service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the shared client for resume CRUD and validates envelopes', async () => {
    api.get
      .mockResolvedValueOnce(envelope([{ id: 2, title: 'Resume' }]))
      .mockResolvedValueOnce(envelope({ id: 2, title: 'Resume' }))
    api.post.mockResolvedValue(envelope({ id: 3, title: 'New resume' }))
    api.patch.mockResolvedValue(envelope({ id: 2, title: 'Updated resume' }))
    api.delete.mockResolvedValue({ status: 204 })

    await expect(getResumes()).resolves.toHaveLength(1)
    await expect(getResume(2)).resolves.toMatchObject({ id: 2 })
    await expect(createResume({ title: 'New resume' })).resolves.toMatchObject({
      id: 3,
    })
    await expect(updateResume(2, { title: 'Updated resume' })).resolves.toMatchObject({
      title: 'Updated resume',
    })
    await expect(deleteResume(2)).resolves.toBeUndefined()
    expect(api.get.mock.calls).toEqual([['/resumes/'], ['/resumes/2/']])
    expect(api.post).toHaveBeenCalledWith('/resumes/', { title: 'New resume' })
    expect(api.patch).toHaveBeenCalledWith('/resumes/2/', {
      title: 'Updated resume',
    })
    expect(api.delete).toHaveBeenCalledWith('/resumes/2/')
  })

  it('calls the actual nested CRUD, duplicate and import endpoints', async () => {
    api.post.mockResolvedValue(envelope({ id: 8 }))
    api.patch.mockResolvedValue(envelope({ id: 8 }))
    api.delete.mockResolvedValue({ status: 204 })

    await addEducation(7, { institution: 'North University' })
    await updateSkill(7, 8, { skill_name: 'Python' })
    await deleteExperience(7, 9)
    await duplicateResume(7, { title: 'Copy' })
    await importProfile(7, { mode: 'fill_empty' })
    await addCustomSection(7, { section_type: 'publications', title: 'Publications' })

    expect(api.post.mock.calls).toEqual([
      ['/resumes/7/education/', { institution: 'North University' }],
      ['/resumes/7/duplicate/', { title: 'Copy' }],
      ['/resumes/7/import-profile/', { mode: 'fill_empty' }],
      [
        '/resumes/7/sections/',
        { section_type: 'publications', title: 'Publications' },
      ],
    ])
    expect(api.patch).toHaveBeenCalledWith('/resumes/7/skills/8/', {
      skill_name: 'Python',
    })
    expect(api.delete).toHaveBeenCalledWith('/resumes/7/experience/9/')
  })

  it('supports generic sections and version history endpoints', async () => {
    api.post.mockResolvedValue(envelope({ id: 10, version_number: 1 }))
    api.get
      .mockResolvedValueOnce(envelope([{ id: 10, version_number: 1 }]))
      .mockResolvedValueOnce(envelope({ id: 10, version_number: 1 }))

    await addResumeSection(5, 'project', { project_name: 'Portfolio' })
    await expect(createResumeVersion(5)).resolves.toMatchObject({ version_number: 1 })
    await expect(getResumeVersions(5)).resolves.toHaveLength(1)
    await expect(getResumeVersion(5, 10)).resolves.toMatchObject({ id: 10 })
    expect(api.post).toHaveBeenCalledWith('/resumes/5/versions/')
    expect(api.get.mock.calls).toEqual([
      ['/resumes/5/versions/'],
      ['/resumes/5/versions/10/'],
    ])
  })

  it('supports primary selection and version restoration endpoints', async () => {
    api.post
      .mockResolvedValueOnce(envelope({ id: 5, is_primary: true }))
      .mockResolvedValueOnce(envelope({
        resume: { id: 5 },
        restored_version: { id: 10 },
      }))

    await expect(setPrimaryResume(5)).resolves.toMatchObject({ is_primary: true })
    await expect(
      restoreResumeVersion(5, 10),
    ).resolves.toMatchObject({ resume: { id: 5 } })
    expect(api.post.mock.calls).toEqual([
      ['/resumes/5/set-primary/'],
      ['/resumes/5/versions/restore/10/'],
    ])
  })

  it('requests PDF and DOCX exports with blob responses', async () => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:resume'),
      revokeObjectURL: vi.fn(),
    })
    api.get.mockResolvedValue({
      data: new Blob(['resume']),
      headers: { 'content-disposition': 'attachment; filename="Backend-Resume.pdf"' },
    })

    await expect(downloadResumePdf(5, 'Backend Resume')).resolves.toBe(
      'Backend-Resume.pdf',
    )
    await expect(downloadResumeDocx(5, 'Backend Resume')).resolves.toBe(
      'Backend-Resume.pdf',
    )
    expect(api.get).toHaveBeenCalledWith(
      '/resumes/5/export/pdf/',
      { responseType: 'blob' },
    )
    expect(api.get).toHaveBeenCalledWith(
      '/resumes/5/export/docx/',
      { responseType: 'blob' },
    )
  })

  it('rejects unknown sections and malformed envelopes', async () => {
    await expect(addResumeSection(1, 'unknown', {})).rejects.toThrow(
      'Unknown resume section.',
    )
    api.get.mockResolvedValue({ data: { success: false } })
    await expect(getResume(1)).rejects.toThrow(
      'The resume service returned an unexpected resume response.',
    )
  })

  it('formats validation, timeout, network, authorization and not-found errors', () => {
    expect(
      getResumeErrorMessage({
        response: {
          data: {
            message: 'Request validation failed.',
            error: { details: { end_date: 'Invalid date range.' } },
          },
        },
      }),
    ).toBe('Request validation failed. Invalid date range.')
    expect(getResumeErrorMessage({ code: 'ETIMEDOUT' })).toMatch(/too long to respond/)
    expect(getResumeErrorMessage(new Error('offline'))).toMatch(/Check your connection/)
    expect(
      getResumeErrorMessage({ response: { status: 401 } }),
    ).toMatch(/session has expired/)
    expect(
      getResumeErrorMessage({ response: { status: 404 } }),
    ).toMatch(/could not be found/)
  })
})
