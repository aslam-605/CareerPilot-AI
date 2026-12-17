import { describe, expect, it } from 'vitest'

import {
  attachAIModeMetadata,
  isAIDemoMode,
  isDemoAIResponse,
} from './aiMode.js'

describe('AI mode metadata', () => {
  it('attaches demo labels without changing API data shape', () => {
    const data = { answer: 'Fictional sample.' }
    attachAIModeMetadata(data, {
      mode: 'demo',
      response_type: 'sample',
    })

    expect(isDemoAIResponse(data)).toBe(true)
    expect(Object.keys(data)).toEqual(['answer'])
  })

  it('identifies AI Memory demo mode without labeling actual context as sample output', () => {
    const context = { sections: { skills: [] } }
    attachAIModeMetadata(context, { ai_mode: 'demo' })

    expect(isAIDemoMode(context)).toBe(true)
    expect(isDemoAIResponse(context)).toBe(false)
  })
})
