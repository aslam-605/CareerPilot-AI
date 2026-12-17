export const navigationSections = [
  {
    label: 'Workspace',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: 'bi-grid-1x2' },
      { to: '/resume-studio', label: 'Resume Studio', icon: 'bi-file-earmark-person' },
      { to: '/ai-resume-assistant', label: 'AI Resume Assistant', icon: 'bi-stars' },
      { to: '/jobs', label: 'Job Discovery', icon: 'bi-search' },
      { to: '/applications', label: 'Applications', icon: 'bi-kanban' },
      { to: '/ai-memory', label: 'AI Memory', icon: 'bi-cpu' },
    ],
  },
  {
    label: 'Career tools',
    items: [
      { to: '/career-coach', label: 'Career Coach', icon: 'bi-chat-square-text' },
      { to: '/ats-analyzer', label: 'ATS Analyzer', icon: 'bi-clipboard-check' },
      { to: '/analytics', label: 'Analytics', icon: 'bi-graph-up' },
    ],
  },
  {
    label: 'Account',
    items: [
      { to: '/onboarding', label: 'My profile', icon: 'bi-person-vcard' },
      { to: '/settings', label: 'Settings', icon: 'bi-gear' },
    ],
  },
]

export function getNavigationTitle(pathname) {
  const exactMatch = navigationSections
    .flatMap((section) => section.items)
    .find((item) => item.to === pathname)?.label
  if (exactMatch) return exactMatch
  if (pathname.startsWith('/resume-studio/')) return 'Resume Studio'
  if (pathname.startsWith('/jobs')) return 'Job Discovery'
  return 'Workspace'
}
