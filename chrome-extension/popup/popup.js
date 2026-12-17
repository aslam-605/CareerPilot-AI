const status = document.querySelector('#status')
const fields = document.querySelector('#fields')

async function getToken() {
  const { extensionToken } = await chrome.storage.session.get('extensionToken')
  return extensionToken
}

async function sendToTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) throw new Error('No active tab.')
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['content/detect-form.js'],
  })
  return chrome.tabs.sendMessage(tab.id, message)
}

async function refresh() {
  const token = await getToken()
  status.textContent = token ? 'Connected' : 'Not connected'
  document.querySelector('#disconnect').hidden = !token
  document.querySelector('#connect').hidden = Boolean(token)
}

document.querySelector('#connect').addEventListener('click', async () => {
  const email = window.prompt('CareerPilot email')
  const password = window.prompt('CareerPilot password')
  if (!email || !password) return
  const response = await chrome.runtime.sendMessage({
    type: 'CONNECT',
    email,
    password,
  })
  if (!response?.ok) {
    status.textContent = response?.error || 'Connection failed.'
    return
  }
  await refresh()
})

document.querySelector('#disconnect').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'DISCONNECT' })
  await refresh()
})

document.querySelector('#detect').addEventListener('click', async () => {
  try {
    const detected = await sendToTab({ type: 'DETECT_FIELDS' })
    fields.textContent = detected.fields.length
      ? detected.fields.map((item) => `${item.label}: ${item.fieldType}`).join('\n')
      : 'No supported fields detected.'
  } catch (error) {
    fields.textContent = error.message
  }
})

document.querySelector('#autofill').addEventListener('click', async () => {
  const token = await getToken()
  if (!token) {
    status.textContent = 'Connect before autofilling.'
    return
  }
  const response = await chrome.runtime.sendMessage({ type: 'GET_PROFILE' })
  if (!response?.ok) {
    fields.textContent = response?.error || 'Profile unavailable.'
    return
  }
  const detected = await sendToTab({ type: 'DETECT_FIELDS' })
  const selected = detected.fields.filter((item) =>
    ['first_name', 'last_name', 'full_name', 'email', 'phone', 'location',
      'linkedin_url', 'portfolio_url', 'github_url', 'professional_summary',
      'skills'].includes(item.fieldType),
  )
  if (selected.length === 0) {
    fields.textContent = 'No supported fields are available.'
    return
  }
  await sendToTab({
    type: 'AUTOFILL',
    fields: selected,
    profile: response.profile,
  })
  fields.textContent = `Reviewed ${selected.length} supported field(s).`
})

document.querySelector('#draft').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const companyName = window.prompt('Company name (leave blank only if unknown)')
  const jobTitle = window.prompt('Job title (leave blank only if unknown)')
  if (!companyName || !jobTitle) {
    fields.textContent = 'Company name and job title are required for a draft.'
    return
  }
  await chrome.runtime.sendMessage({
    type: 'CREATE_DRAFT',
    pageUrl: tab?.url || '',
    companyName,
    jobTitle,
  })
  fields.textContent = 'Draft synchronization requested.'
})

document.querySelector('#confirm').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'CONFIRM_SUBMISSION' })
  fields.textContent = 'Submission confirmation requested.'
})

document.querySelector('#answer').addEventListener('click', async () => {
  const question = window.prompt('Enter the application question')
  if (!question) return
  const response = await chrome.runtime.sendMessage({
    type: 'APPLICATION_ANSWER',
    question,
  })
  fields.textContent = response?.ok
    ? `${response.answer.suggested_answer}\n\nReview before inserting.`
    : response?.error || 'Answer suggestion unavailable.'
})

refresh()
