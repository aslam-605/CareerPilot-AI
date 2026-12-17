import api from '../../services/api.js'
import { attachAIModeMetadata } from '../../services/aiMode.js'

const timeout = { timeout: 125000 }

function unwrap(response, name) {
  const payload = response?.data
  if (payload?.success !== true || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new Error(`The career coach returned an unexpected ${name} response.`)
  }
  return attachAIModeMetadata(payload.data, payload)
}

export async function getCoachOverview() {
  return unwrap(await api.get('/ai/coach/overview/'), 'overview')
}

export async function askCareerCoach(question, resumeId) {
  return unwrap(await api.post('/ai/coach/guidance/', {
    question,
    ...(resumeId ? { resume_id: Number(resumeId) } : {}),
  }, timeout), 'guidance')
}

export async function generateInterviewQuestions(data) {
  return unwrap(await api.post('/ai/interviews/questions/', data, timeout), 'questions')
}

export async function startMockInterview(questionSetId) {
  return unwrap(
    await api.post(`/ai/interviews/question-sets/${questionSetId}/start/`, {}, timeout),
    'interview',
  )
}

export async function submitInterviewAnswer(sessionId, answer) {
  return unwrap(
    await api.post(`/ai/interviews/sessions/${sessionId}/answer/`, { answer }, timeout),
    'answer evaluation',
  )
}

export async function completeInterview(sessionId) {
  return unwrap(
    await api.post(`/ai/interviews/sessions/${sessionId}/complete/`, {}, timeout),
    'interview report',
  )
}

export async function getInterviewHistory() {
  return unwrap(await api.get('/ai/interviews/history/'), 'interview history')
}

export async function generateLearningRoadmap(targetRole) {
  return unwrap(
    await api.post('/ai/roadmaps/', { target_role: targetRole }, timeout),
    'roadmap',
  )
}

export async function updateLearningProgress(roadmapId, itemIndex, status) {
  return unwrap(
    await api.patch(`/ai/roadmaps/${roadmapId}/progress/`, {
      item_index: itemIndex,
      status,
    }),
    'learning progress',
  )
}

export async function getLearningRoadmaps() {
  return unwrap(await api.get('/ai/roadmaps/'), 'roadmaps')
}

export async function generateApplicationAnswer(question, resumeId, jobDescription) {
  return unwrap(await api.post('/ai/application-question/', {
    question,
    ...(resumeId ? { resume_id: Number(resumeId) } : {}),
    ...(jobDescription ? { job_description: jobDescription } : {}),
  }, timeout), 'application answer')
}
