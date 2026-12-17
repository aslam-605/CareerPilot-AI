import api from './api.js'

const collectionPaths = {
  education: '/profile/education/',
  experience: '/profile/experience/',
  skills: '/profile/skills/',
  projects: '/profile/projects/',
  certifications: '/profile/certifications/',
}

function unwrap(response) {
  const payload = response?.data
  if (
    payload?.success !== true ||
    !Object.prototype.hasOwnProperty.call(payload, 'data')
  ) {
    throw new Error('The profile service returned an unexpected response.')
  }
  return payload.data
}

function assertCollection(value, name) {
  if (!Array.isArray(value)) {
    throw new Error(`The profile service returned an invalid ${name} list.`)
  }
  return value
}

function assertObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`The profile service returned invalid ${name}.`)
  }
  return value
}

function assertProgress(value) {
  if (
    !value ||
    !Number.isFinite(value.completion_percentage) ||
    value.completion_percentage < 0 ||
    value.completion_percentage > 100 ||
    typeof value.onboarding_completed !== 'boolean' ||
    !Array.isArray(value.completed_sections) ||
    !Array.isArray(value.missing_sections) ||
    !Array.isArray(value.sections)
  ) {
    throw new Error('The profile service returned invalid onboarding progress.')
  }
  return value
}

async function getData(path) {
  return unwrap(await api.get(path))
}

export async function getOnboardingProgress() {
  return assertProgress(await getData('/profile/onboarding-progress/'))
}

export async function loadOnboardingData() {
  const [
    profile,
    education,
    experience,
    skills,
    projects,
    certifications,
    preferences,
    goals,
    progress,
  ] = await Promise.all([
    getData('/profile/'),
    getData(collectionPaths.education),
    getData(collectionPaths.experience),
    getData(collectionPaths.skills),
    getData(collectionPaths.projects),
    getData(collectionPaths.certifications),
    getData('/profile/preferences/'),
    getData('/profile/goals/'),
    getOnboardingProgress(),
  ])

  return {
    profile: assertObject(profile, 'personal information'),
    education: assertCollection(education, 'education'),
    experience: assertCollection(experience, 'experience'),
    skills: assertCollection(skills, 'skills'),
    projects: assertCollection(projects, 'projects'),
    certifications: assertCollection(certifications, 'certifications'),
    preferences: assertObject(preferences, 'career preferences'),
    goals: assertObject(goals, 'career goals'),
    progress,
  }
}

export async function updateProfile(values) {
  return unwrap(await api.patch('/profile/', values))
}

export async function updatePreferences(values) {
  return unwrap(await api.patch('/profile/preferences/', values))
}

export async function updateGoals(values) {
  return unwrap(await api.patch('/profile/goals/', values))
}

export async function createProfileRecord(collection, values) {
  const path = collectionPaths[collection]
  if (!path) {
    throw new Error('Unknown profile collection.')
  }
  return unwrap(await api.post(path, values))
}

export async function updateProfileRecord(collection, id, values) {
  const path = collectionPaths[collection]
  if (!path) {
    throw new Error('Unknown profile collection.')
  }
  return unwrap(await api.patch(`${path}${id}/`, values))
}

export async function deleteProfileRecord(collection, id) {
  const path = collectionPaths[collection]
  if (!path) {
    throw new Error('Unknown profile collection.')
  }
  await api.delete(`${path}${id}/`)
}
