import api from './api.js'

const RESUME_PATH = '/resumes/'
const SECTION_PATHS = {
  education: 'education',
  experience: 'experience',
  project: 'projects',
  skill: 'skills',
  certification: 'certifications',
  customSection: 'sections',
}

function unwrap(response, resourceName) {
  const payload = response?.data
  if (
    payload?.success !== true ||
    !Object.prototype.hasOwnProperty.call(payload, 'data')
  ) {
    throw new Error(`The resume service returned an unexpected ${resourceName} response.`)
  }
  return payload.data
}

function assertObject(value, resourceName) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`The resume service returned invalid ${resourceName}.`)
  }
  return value
}

function assertArray(value, resourceName) {
  if (!Array.isArray(value)) {
    throw new Error(`The resume service returned an invalid ${resourceName} list.`)
  }
  return value
}

function resumePath(resumeId) {
  return `${RESUME_PATH}${encodeURIComponent(resumeId)}/`
}

function sectionPath(resumeId, section, recordId) {
  const sectionName = SECTION_PATHS[section]
  if (!sectionName) {
    throw new Error('Unknown resume section.')
  }
  const collectionPath = `${resumePath(resumeId)}${sectionName}/`
  return recordId === undefined
    ? collectionPath
    : `${collectionPath}${encodeURIComponent(recordId)}/`
}

export async function getResumes() {
  return assertArray(unwrap(await api.get(RESUME_PATH), 'resume list'), 'resumes')
}

export async function getResume(resumeId) {
  return assertObject(
    unwrap(await api.get(resumePath(resumeId)), 'resume'),
    'resume',
  )
}

export async function createResume(data) {
  return assertObject(
    unwrap(await api.post(RESUME_PATH, data), 'resume'),
    'resume',
  )
}

export async function updateResume(resumeId, data) {
  return assertObject(
    unwrap(await api.patch(resumePath(resumeId), data), 'resume'),
    'resume',
  )
}

export async function deleteResume(resumeId) {
  await api.delete(resumePath(resumeId))
}

export async function duplicateResume(resumeId, data = {}) {
  return assertObject(
    unwrap(
      await api.post(`${resumePath(resumeId)}duplicate/`, data),
      'resume duplicate',
    ),
    'resume duplicate',
  )
}

export async function setPrimaryResume(resumeId) {
  return assertObject(
    unwrap(
      await api.post(`${resumePath(resumeId)}set-primary/`),
      'primary resume',
    ),
    'primary resume',
  )
}

export async function addResumeSection(resumeId, section, data) {
  return assertObject(
    unwrap(
      await api.post(sectionPath(resumeId, section), data),
      `${section} record`,
    ),
    `${section} record`,
  )
}

export async function updateResumeSection(resumeId, section, recordId, data) {
  return assertObject(
    unwrap(
      await api.patch(sectionPath(resumeId, section, recordId), data),
      `${section} record`,
    ),
    `${section} record`,
  )
}

export async function deleteResumeSection(resumeId, section, recordId) {
  await api.delete(sectionPath(resumeId, section, recordId))
}

export const addEducation = (resumeId, data) =>
  addResumeSection(resumeId, 'education', data)
export const updateEducation = (resumeId, id, data) =>
  updateResumeSection(resumeId, 'education', id, data)
export const deleteEducation = (resumeId, id) =>
  deleteResumeSection(resumeId, 'education', id)

export const addExperience = (resumeId, data) =>
  addResumeSection(resumeId, 'experience', data)
export const updateExperience = (resumeId, id, data) =>
  updateResumeSection(resumeId, 'experience', id, data)
export const deleteExperience = (resumeId, id) =>
  deleteResumeSection(resumeId, 'experience', id)

export const addProject = (resumeId, data) =>
  addResumeSection(resumeId, 'project', data)
export const updateProject = (resumeId, id, data) =>
  updateResumeSection(resumeId, 'project', id, data)
export const deleteProject = (resumeId, id) =>
  deleteResumeSection(resumeId, 'project', id)

export const addSkill = (resumeId, data) =>
  addResumeSection(resumeId, 'skill', data)
export const updateSkill = (resumeId, id, data) =>
  updateResumeSection(resumeId, 'skill', id, data)
export const deleteSkill = (resumeId, id) =>
  deleteResumeSection(resumeId, 'skill', id)

export const addCertification = (resumeId, data) =>
  addResumeSection(resumeId, 'certification', data)
export const updateCertification = (resumeId, id, data) =>
  updateResumeSection(resumeId, 'certification', id, data)
export const deleteCertification = (resumeId, id) =>
  deleteResumeSection(resumeId, 'certification', id)

export const addCustomSection = (resumeId, data) =>
  addResumeSection(resumeId, 'customSection', data)
export const updateCustomSection = (resumeId, id, data) =>
  updateResumeSection(resumeId, 'customSection', id, data)
export const deleteCustomSection = (resumeId, id) =>
  deleteResumeSection(resumeId, 'customSection', id)

export async function importProfile(resumeId, data) {
  return assertObject(
    unwrap(
      await api.post(`${resumePath(resumeId)}import-profile/`, data),
      'profile import',
    ),
    'profile import',
  )
}

export async function createResumeVersion(resumeId) {
  return assertObject(
    unwrap(
      await api.post(`${resumePath(resumeId)}versions/`),
      'resume version',
    ),
    'resume version',
  )
}

export async function getResumeVersions(resumeId) {
  return assertArray(
    unwrap(
      await api.get(`${resumePath(resumeId)}versions/`),
      'resume versions',
    ),
    'resume versions',
  )
}

export async function getResumeVersion(resumeId, versionId) {
  return assertObject(
    unwrap(
      await api.get(
        `${resumePath(resumeId)}versions/${encodeURIComponent(versionId)}/`,
      ),
      'resume version',
    ),
    'resume version',
  )
}

export async function restoreResumeVersion(resumeId, versionId) {
  return assertObject(
    unwrap(
      await api.post(
        `${resumePath(resumeId)}versions/restore/${encodeURIComponent(versionId)}/`,
      ),
      'resume version restore',
    ),
    'resume version restore',
  )
}

async function downloadResumeExport(resumeId, format, resumeTitle) {
  const response = await api.get(
    `${resumePath(resumeId)}export/${format}/`,
    { responseType: 'blob' },
  )
  const disposition = response.headers?.['content-disposition']
  const filenameMatch = disposition?.match(/filename="?([^";]+)"?/i)
  const fallbackExtension = format === 'docx' ? 'docx' : 'pdf'
  const fallbackName = `${resumeTitle || 'Resume'}.${fallbackExtension}`
  const filename = filenameMatch?.[1] || fallbackName
  const url = window.URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(url)
  return filename
}

export function downloadResumePdf(resumeId, resumeTitle) {
  return downloadResumeExport(resumeId, 'pdf', resumeTitle)
}

export function downloadResumeDocx(resumeId, resumeTitle) {
  return downloadResumeExport(resumeId, 'docx', resumeTitle)
}

function flattenErrorDetails(details) {
  if (typeof details === 'string') return details
  if (Array.isArray(details)) return details.map(flattenErrorDetails).join(' ')
  if (details && typeof details === 'object') {
    return Object.values(details)
      .map(flattenErrorDetails)
      .filter(Boolean)
      .join(' ')
  }
  return ''
}

export function getResumeErrorMessage(error) {
  const payload = error?.response?.data
  if (payload?.message) {
    const details = flattenErrorDetails(payload.error?.details)
    return details ? `${payload.message} ${details}` : payload.message
  }
  if (error?.code === 'ERR_BACKEND_NOT_CONFIGURED') {
    return error.message
  }
  if (!error?.response) {
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      return 'The server took too long to respond. Please try again.'
    }
    return 'Could not reach the server. Check your connection and try again.'
  }
  if (error.response.status === 401) {
    return 'Your session has expired. Sign in again to continue.'
  }
  if (error.response.status === 404) {
    return 'This resume could not be found or is no longer available.'
  }
  return 'The request could not be completed. Please try again.'
}
