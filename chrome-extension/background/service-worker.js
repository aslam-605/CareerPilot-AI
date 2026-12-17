const API_BASE = 'http://localhost:8000/api/applications'
const AI_API_BASE = 'http://localhost:8000/api/ai'

async function request(path, options = {}) {
  const { extensionToken } = await chrome.storage.session.get('extensionToken')
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' }
  if (extensionToken) headers['X-CareerPilot-Extension-Token'] = extensionToken
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers })
  if (!response.ok) {
    let message = 'CareerPilot request failed.'
    try {
      const payload = await response.json()
      message = payload.message || message
    } catch {}
    throw new Error(message)
  }
  return response.json()
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  async function run() {
    if (message.type === 'CONNECT') {
      const payload = await request('/extension/connect/', {
        method: 'POST',
        body: JSON.stringify({
          email: message.email,
          password: message.password,
        }),
      })
      await chrome.storage.session.set({
        extensionToken: payload.data.session_token,
      })
      return { ok: true }
    }
    if (message.type === 'DISCONNECT') {
      try {
        await request('/extension/disconnect/', { method: 'POST', body: '{}' })
      } finally {
        await chrome.storage.session.remove('extensionToken')
      }
      return { ok: true }
    }
    if (message.type === 'GET_PROFILE') {
      const payload = await request('/extension/profile/')
      return { ok: true, profile: payload.data.profile }
    }
    if (message.type === 'CREATE_DRAFT') {
      const payload = await request('/extension/draft/', {
        method: 'POST',
        body: JSON.stringify({
          company_name: message.companyName || '',
          job_title: message.jobTitle || '',
          job_url: message.pageUrl || '',
        }),
      })
      await chrome.storage.session.set({
        applicationId: payload.data.id,
      })
      return { ok: true, application: payload.data }
    }
    if (message.type === 'CONFIRM_SUBMISSION') {
      const { applicationId } = await chrome.storage.session.get('applicationId')
      if (!applicationId) throw new Error('Create an application draft first.')
      await request(`/extension/${applicationId}/confirm-submission/`, {
        method: 'POST',
        body: JSON.stringify({ confirmed: true }),
      })
      return { ok: true }
    }
    if (message.type === 'APPLICATION_ANSWER') {
      const { extensionToken } = await chrome.storage.session.get('extensionToken')
      const response = await fetch(`${AI_API_BASE}/application-question/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CareerPilot-Extension-Token': extensionToken || '',
        },
        body: JSON.stringify({ question: message.question }),
      })
      if (!response.ok) throw new Error('Application answer could not be generated.')
      const payload = await response.json()
      return { ok: true, answer: payload.data }
    }
  }
  run().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message }))
  return true
})
