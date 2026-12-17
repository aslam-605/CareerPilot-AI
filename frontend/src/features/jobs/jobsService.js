import api from '../../services/api.js'

function unwrap(response, name) {
  const payload = response?.data
  if (payload?.success !== true || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new Error(`The jobs service returned an unexpected ${name} response.`)
  }
  return payload.data
}

export async function searchJobs(params = {}) {
  return unwrap(await api.get('/jobs/', { params }), 'job search')
}

export async function getJob(jobId) {
  return unwrap(await api.get(`/jobs/${encodeURIComponent(jobId)}/`), 'job detail')
}

export async function saveJob(jobId, resumeId) {
  return unwrap(
    await api.post(
      `/jobs/${encodeURIComponent(jobId)}/save/`,
      resumeId ? { resume_id: Number(resumeId) } : {},
    ),
    'saved job',
  )
}

export async function unsaveJob(jobId) {
  await api.delete(`/jobs/${encodeURIComponent(jobId)}/unsave/`)
}

export async function getSavedJobs() {
  return unwrap(await api.get('/jobs/saved/'), 'saved jobs')
}

export async function matchJob(jobId, resumeId) {
  return unwrap(
    await api.post(
      `/jobs/${encodeURIComponent(jobId)}/match/`,
      resumeId ? { resume_id: Number(resumeId) } : {},
    ),
    'job match',
  )
}

export async function getRecommendedJobs(resumeId) {
  return unwrap(
    await api.get('/jobs/recommendations/', {
      params: resumeId ? { resume_id: resumeId } : {},
    }),
    'recommendations',
  )
}

export async function dismissJobRecommendation(jobId) {
  return unwrap(
    await api.post(`/jobs/${encodeURIComponent(jobId)}/dismiss/`, {}),
    'dismissed recommendation',
  )
}
