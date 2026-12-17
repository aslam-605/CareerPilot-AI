import api from '../../services/api.js'

function unwrap(response, name) {
  const payload = response?.data
  if (payload?.success !== true || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new Error(`The applications service returned an unexpected ${name} response.`)
  }
  return payload.data
}

export async function getApplications(params = {}) {
  return unwrap(await api.get('/applications/', { params }), 'application list')
}

export async function createApplication(data) {
  return unwrap(await api.post('/applications/', data), 'application')
}

export async function createApplicationFromJob(jobId, resumeId) {
  return unwrap(
    await api.post('/applications/from-job/', {
      job_id: Number(jobId),
      ...(resumeId ? { resume_id: Number(resumeId) } : {}),
    }),
    'draft application',
  )
}

export async function updateApplication(applicationId, data) {
  return unwrap(
    await api.patch(`/applications/${encodeURIComponent(applicationId)}/`, data),
    'application',
  )
}

export async function updateApplicationStatus(applicationId, status, confirmSubmission = false) {
  return unwrap(
    await api.post(
      `/applications/${encodeURIComponent(applicationId)}/status/`,
      { status, confirm_submission: confirmSubmission },
    ),
    'application status',
  )
}

export async function deleteApplication(applicationId) {
  await api.delete(`/applications/${encodeURIComponent(applicationId)}/`)
}
