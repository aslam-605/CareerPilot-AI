export function attachAIModeMetadata(data, payload) {
  if (!data || typeof data !== 'object') return data

  const metadata = {}
  if (payload?.mode) metadata.mode = payload.mode
  if (payload?.response_type) metadata.response_type = payload.response_type
  if (payload?.ai_mode) metadata.ai_mode = payload.ai_mode
  for (const [key, value] of Object.entries(metadata)) {
    Object.defineProperty(data, key, {
      configurable: true,
      enumerable: false,
      value,
    })
  }
  return data
}

export function isDemoAIResponse(value) {
  return value?.mode === 'demo' && value?.response_type === 'sample'
}

export function isAIDemoMode(value) {
  return value?.mode === 'demo' || value?.ai_mode === 'demo'
}
