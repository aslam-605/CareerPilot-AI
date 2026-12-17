import { Link } from 'react-router-dom'

import EmptyState from '../components/ui/EmptyState.jsx'
import MetricCard from '../components/ui/MetricCard.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import OnboardingProgressCard from '../components/OnboardingProgressCard.jsx'

const metrics = [
  {
    label: 'Applications',
    value: 'Not available',
    description: 'Application tracking is planned for a later phase.',
    icon: 'bi-send',
  },
  {
    label: 'Resume insights',
    value: 'Not available',
    description: 'Resume tools are planned for a later phase.',
    icon: 'bi-file-earmark-text',
  },
  {
    label: 'Job matches',
    value: 'Not available',
    description: 'Job discovery is planned for a later phase.',
    icon: 'bi-bullseye',
  },
  {
    label: 'Career activity',
    value: 'Not available',
    description: 'Your activity will appear as features are implemented.',
    icon: 'bi-activity',
  },
]

function DashboardPage() {
  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Your career workspace"
        description="A clear starting point for the tools that will support your next move."
        action={
          <Link className="btn btn-primary" to="/job-discovery">
            Explore the workspace
            <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
          </Link>
        }
      />

      <OnboardingProgressCard />

      <section className="row g-3 mb-4" aria-label="Workspace overview">
        {metrics.map((metric) => (
          <div className="col-12 col-sm-6 col-xl-3" key={metric.label}>
            <MetricCard {...metric} />
          </div>
        ))}
      </section>

      <section className="dashboard-panels">
        <article className="workspace-panel">
          <div className="workspace-panel__heading">
            <div>
              <p className="page-header__eyebrow">Your activity</p>
              <h2>Progress, when you are ready</h2>
            </div>
            <span className="panel-label">Foundation</span>
          </div>
          <EmptyState
            icon="bi-journal-check"
            title="Your workspace is ready"
            description="Activity and personal data will appear here after their features are built. No sample account data is shown."
          />
        </article>

        <article className="workspace-panel quick-links-panel">
          <div className="workspace-panel__heading">
            <div>
              <p className="page-header__eyebrow">Explore</p>
              <h2>Workspace modules</h2>
            </div>
          </div>
          <div className="quick-links">
            <Link to="/resume-studio">
              <span><i className="bi bi-file-earmark-person" aria-hidden="true" /></span>
              <span><strong>Resume Studio</strong><small>Planned module</small></span>
              <i className="bi bi-chevron-right" aria-hidden="true" />
            </Link>
            <Link to="/job-discovery">
              <span><i className="bi bi-search" aria-hidden="true" /></span>
              <span><strong>Job Discovery</strong><small>Planned module</small></span>
              <i className="bi bi-chevron-right" aria-hidden="true" />
            </Link>
            <Link to="/applications">
              <span><i className="bi bi-kanban" aria-hidden="true" /></span>
              <span><strong>Application Tracker</strong><small>Planned module</small></span>
              <i className="bi bi-chevron-right" aria-hidden="true" />
            </Link>
          </div>
        </article>
      </section>
    </>
  )
}

export default DashboardPage
