function conservativeFieldType(input) {
  const text = [
    input.name,
    input.id,
    input.placeholder,
    input.getAttribute('aria-label'),
  ].filter(Boolean).join(' ').toLowerCase()
  if (/(linkedin)/.test(text)) return 'linkedin_url'
  if (/(portfolio)/.test(text)) return 'portfolio_url'
  if (/(github)/.test(text)) return 'github_url'
  if (/(professional.*summary|summary|about yourself)/.test(text)) return 'professional_summary'
  if (/(skills|technologies)/.test(text)) return 'skills'
  if (/(e-mail|email)/.test(text)) return 'email'
  if (/(phone|telephone|mobile)/.test(text)) return 'phone'
  if (/(location|city|address)/.test(text)) return 'location'
  if (/(first.*name)/.test(text)) return 'first_name'
  if (/(last.*name)/.test(text)) return 'last_name'
  if (/(full.*name|^name$)/.test(text)) return 'full_name'
  return null
}

function detectFields() {
  return Array.from(document.querySelectorAll('input, textarea, select'))
    .filter((input) => {
      if (input.type === 'password' || input.type === 'hidden') return false
      if (input.disabled || input.readOnly) return false
      return true
    })
    .map((input) => {
      const fieldType = conservativeFieldType(input)
      if (!fieldType) return null
      return {
        fieldType,
        label: input.getAttribute('aria-label') || input.name || input.id || fieldType,
        selector: input.id ? `#${CSS.escape(input.id)}` : null,
      }
    })
    .filter(Boolean)
}

function setValue(input, value) {
  if (!value || input.value) return false
  const prototype = input.tagName === 'TEXTAREA'
    ? HTMLTextAreaElement.prototype
    : input.tagName === 'SELECT'
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'DETECT_FIELDS') {
    sendResponse({ fields: detectFields() })
    return true
  }
  if (message.type === 'AUTOFILL') {
    let filled = 0
    for (const field of message.fields) {
      const input = field.selector
        ? document.querySelector(field.selector)
        : null
      if (!input) continue
      const value =
        field.fieldType === 'full_name' ? message.profile.full_name :
        field.fieldType === 'first_name' ? message.profile.full_name?.split(' ')[0] :
        field.fieldType === 'last_name' ? message.profile.full_name?.split(' ').slice(1).join(' ') :
        field.fieldType === 'skills' ? message.profile.skills?.join(', ') :
        message.profile[field.fieldType]
      if (setValue(input, value)) filled += 1
    }
    sendResponse({ filled })
  }
  return true
})
