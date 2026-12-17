import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AIMemoryPage from './AIMemoryPage.jsx'
import {
  acceptSuggestion,
  getAIProfileContext,
  getMemoryHistory,
  getMemoryStatus,
  getPendingSuggestions,
  rejectSuggestion,
  synchronizeMemory,
} from '../services/aiMemory.js'

vi.mock('../services/aiMemory.js', () => ({
  acceptSuggestion: vi.fn(),
  getAIProfileContext: vi.fn(),
  getMemoryErrorMessage: vi.fn((error) => error?.message ?? 'Request failed.'),
  getMemoryHistory: vi.fn(),
  getMemoryStatus: vi.fn(),
  getPendingSuggestions: vi.fn(),
  rejectSuggestion: vi.fn(),
  synchronizeMemory: vi.fn(),
}))

const context = {
  schema_version: 1,
  metadata: {
    approval_status: 'approved',
    source: 'authoritative_profile_records',
    context_version: 2,
    last_updated_at: '2026-12-10T12:00:00Z',
  },
  sections: {
    personal_information: { full_name: 'Taylor Example' },
    professional_summary: {
      headline: 'Backend developer',
      professional_summary: 'Builds reliable APIs.',
    },
    education: [],
    skills: [{ id: 8, name: 'Python', proficiency_level: 'advanced' }],
    projects: [],
    experience: [],
    certifications: [],
    career_preferences: {},
    career_goals: {},
  },
}

const status = {
  context_version: 2,
  needs_refresh: false,
  sync_status: 'synced',
  last_synced_at: '2026-12-10T12:01:00Z',
  embedding: {
    context_version: 2,
    embedding_model_id: null,
    last_indexed_at: null,
    indexing_status: 'not_indexed',
    error_code: null,
  },
}

const historyItem = {
  id: 1,
  section: 'professional_summary',
  field_name: 'headline',
  previous_value: 'Developer',
  new_value: 'Backend developer',
  source: 'manual_edit',
  confirmation_status: 'confirmed',
  created_at: '2026-12-10T12:00:00Z',
}

const suggestion = {
  id: 9,
  section: 'professional_summary',
  field_name: 'headline',
  previous_value: 'Backend developer',
  new_value: 'Platform engineer',
  source: 'resume_import',
  confirmation_status: 'pending',
  created_at: '2026-12-10T12:02:00Z',
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AIMemoryPage />
    </MemoryRouter>,
  )
}

function resolvePageData({
  profileContext = context,
  memoryStatus = status,
  changeHistory = [historyItem],
  pending = [suggestion],
} = {}) {
  getAIProfileContext.mockResolvedValue(profileContext)
  getMemoryStatus.mockResolvedValue(memoryStatus)
  getMemoryHistory.mockResolvedValue(changeHistory)
  getPendingSuggestions.mockResolvedValue(pending)
}

afterEach(() => cleanup())

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', vi.fn(() => true))
  resolvePageData()
})

describe('AI memory dashboard', () => {
  it('shows loading and then the backend-confirmed synchronization overview', async () => {
    let finishContext
    getAIProfileContext.mockReturnValue(
      new Promise((resolve) => {
        finishContext = resolve
      }),
    )
    renderPage()

    expect(screen.getByText('Loading your approved memory…')).toBeTruthy()
    finishContext(context)

    expect(await screen.findByText('Up to date')).toBeTruthy()
    expect(screen.getByText('Context version 2')).toBeTruthy()
    expect(screen.getByText('Last synchronized', { exact: false })).toBeTruthy()
  })

  it('renders only the approved context returned by the API', async () => {
    renderPage()

    expect(await screen.findByText('Taylor Example')).toBeTruthy()
    expect(screen.getAllByText('Backend developer').length).toBeGreaterThan(0)
    expect(screen.getByText('Python')).toBeTruthy()
    expect(screen.queryByText(/fabricated|sample profile/i)).toBeNull()
    expect(screen.getAllByRole('link', { name: /edit profile/i }).length).toBeGreaterThan(0)
  })

  it('labels demo mode without presenting sample responses as approved profile facts', async () => {
    resolvePageData({
      profileContext: { ...context, ai_mode: 'demo' },
    })
    renderPage()

    expect(await screen.findByText(/Demo AI responses are fictional examples/)).toBeTruthy()
    expect(screen.getByText('Taylor Example')).toBeTruthy()
    expect(screen.getByText('Python')).toBeTruthy()
  })

  it('shows an explicit empty-context state without inventing profile facts', async () => {
    resolvePageData({
      profileContext: {
        metadata: { approval_status: 'approved', context_version: 0 },
        sections: {},
      },
      changeHistory: [],
      pending: [],
    })
    renderPage()

    expect(await screen.findByText('Your AI memory is empty')).toBeTruthy()
    expect(screen.getByText(/Nothing has been invented or added for you/)).toBeTruthy()
  })

  it('renders change history and an empty-history state', async () => {
    renderPage()
    expect(await screen.findByText('Previous value')).toBeTruthy()
    expect(screen.getByText('Developer')).toBeTruthy()
    expect(screen.getByText('Manual Edit')).toBeTruthy()

    cleanup()
    resolvePageData({ changeHistory: [], pending: [] })
    renderPage()
    expect(await screen.findByText('No profile changes yet')).toBeTruthy()
  })

  it('renders pending suggestions with approved and proposed values', async () => {
    renderPage()

    expect(await screen.findByText('Needs your review')).toBeTruthy()
    expect(screen.getByText('Existing approved value')).toBeTruthy()
    expect(screen.getByText('Platform engineer')).toBeTruthy()
    expect(screen.getByRole('button', { name: /accept/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /reject/i })).toBeTruthy()
  })

  it('asks before accepting and refreshes context after success', async () => {
    acceptSuggestion.mockResolvedValue({ ...suggestion, confirmation_status: 'confirmed' })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /accept/i }))

    expect(window.confirm).toHaveBeenCalledWith(
      'Are you sure you want to accept this suggestion?',
    )
    await waitFor(() => expect(acceptSuggestion).toHaveBeenCalledWith(9))
    expect(await screen.findByText(/suggestion was accepted/i)).toBeTruthy()
    expect(getAIProfileContext).toHaveBeenCalledTimes(2)
    expect(getPendingSuggestions).toHaveBeenCalledTimes(2)
  })

  it('asks before rejecting and refreshes the suggestions after success', async () => {
    rejectSuggestion.mockResolvedValue({ ...suggestion, confirmation_status: 'rejected' })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /reject/i }))

    expect(window.confirm).toHaveBeenCalledWith(
      'Are you sure you want to reject this suggestion?',
    )
    await waitFor(() => expect(rejectSuggestion).toHaveBeenCalledWith(9))
    expect(await screen.findByText('The suggestion was rejected.')).toBeTruthy()
    expect(getMemoryHistory).toHaveBeenCalledTimes(2)
  })

  it('does not submit an action when the confirmation is declined', async () => {
    window.confirm.mockReturnValue(false)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /accept/i }))

    expect(acceptSuggestion).not.toHaveBeenCalled()
    expect(rejectSuggestion).not.toHaveBeenCalled()
  })

  it('shows backend conflict errors and retains the previously loaded context', async () => {
    acceptSuggestion.mockRejectedValue(new Error('Approved value changed. Review again.'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /accept/i }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Approved value changed. Review again.',
    )
    expect(screen.getByText('Taylor Example')).toBeTruthy()
  })

  it('synchronizes once, confirms success, and reloads memory after the server responds', async () => {
    let finishSync
    synchronizeMemory.mockReturnValue(
      new Promise((resolve) => {
        finishSync = resolve
      }),
    )
    renderPage()
    await screen.findByText('Up to date')

    const syncButton = screen.getByRole('button', { name: /sync now/i })
    fireEvent.click(syncButton)
    fireEvent.click(syncButton)

    await waitFor(() => expect(synchronizeMemory).toHaveBeenCalledTimes(1))
    expect(syncButton.disabled).toBe(true)
    finishSync(status)
    expect(await screen.findByText(/synchronized successfully/i)).toBeTruthy()
    expect(getAIProfileContext).toHaveBeenCalledTimes(2)
    expect(getMemoryStatus).toHaveBeenCalledTimes(2)
  })

  it('keeps the existing context visible when manual synchronization fails', async () => {
    synchronizeMemory.mockRejectedValue(new Error('Synchronization failed.'))
    renderPage()
    await screen.findByText('Taylor Example')

    fireEvent.click(screen.getByRole('button', { name: /sync now/i }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Synchronization failed.',
    )
    expect(screen.getByText('Taylor Example')).toBeTruthy()
    expect(screen.queryByText(/synchronized successfully/i)).toBeNull()
  })

  it('surfaces API errors without claiming synchronization succeeded', async () => {
    resolvePageData()
    getMemoryStatus.mockRejectedValue(new Error('Network unavailable.'))
    renderPage()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Network unavailable.',
    )
    expect(screen.queryByText('Up to date')).toBeNull()
    expect(screen.getByText('Status unavailable')).toBeTruthy()
  })

  it('retains the loaded context and recovers after connectivity returns', async () => {
    getMemoryStatus
      .mockRejectedValueOnce(new Error('The backend is unavailable.'))
      .mockResolvedValueOnce(status)
    synchronizeMemory.mockResolvedValue(status)
    renderPage()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The backend is unavailable.',
    )
    expect(screen.getByText('Taylor Example')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /sync now/i }))

    expect(await screen.findByText('Up to date')).toBeTruthy()
    expect(await screen.findByText(/synchronized successfully/i)).toBeTruthy()
    expect(screen.getByText('Taylor Example')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
