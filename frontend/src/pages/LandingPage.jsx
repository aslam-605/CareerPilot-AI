import { Link } from 'react-router-dom'

import { useAuth } from '../context/useAuth.js'

function LandingPage() {
  const { isAuthenticated } = useAuth()

  return (
    <div className="landing-page">
      <header className="landing-navigation container">
        <Link className="brand-lockup brand-lockup--landing" to="/">
          <span className="brand-mark" aria-hidden="true">
            CP
          </span>
          <span className="brand-name">CareerPilot AI</span>
        </Link>
        <Link
          className="btn btn-outline-primary landing-navigation__link"
          to={isAuthenticated ? '/dashboard' : '/login'}
        >
          {isAuthenticated ? 'Open workspace' : 'Sign in'}
          <i className="bi bi-arrow-up-right" aria-hidden="true" />
        </Link>
      </header>

      <main>
        <section className="landing-hero container">
          <div className="row align-items-center gy-5">
            <div className="col-lg-7">
              <span className="landing-kicker">
                <i className="bi bi-stars" aria-hidden="true" />
                A clearer path to your next role
              </span>
              <h1 className="landing-title">
                Make your next career move with <span>more focus.</span>
              </h1>
              <p className="landing-description">
                CareerPilot AI is being built to bring your job search, career
                tools, and application planning into one considered workspace.
              </p>
              <div className="landing-actions">
                <Link
                  className="btn btn-primary btn-lg"
                  to={isAuthenticated ? '/dashboard' : '/register'}
                >
                  {isAuthenticated ? 'Explore the workspace' : 'Create your account'}
                  <i className="bi bi-arrow-right" aria-hidden="true" />
                </Link>
                <span className="landing-note">Foundation setup in progress</span>
              </div>
            </div>

            <div className="col-lg-5">
              <div className="landing-preview">
                <div className="landing-preview__header">
                  <div>
                    <span className="preview-dot" />
                    <span className="preview-dot" />
                    <span className="preview-dot" />
                  </div>
                  <span>Career workspace</span>
                </div>
                <div className="landing-preview__body">
                  <p className="preview-eyebrow">Your next steps</p>
                  <div className="preview-item">
                    <span className="preview-item__icon">
                      <i className="bi bi-person-workspace" aria-hidden="true" />
                    </span>
                    <span>
                      <strong>Build your profile</strong>
                      <small>Bring your experience together</small>
                    </span>
                  </div>
                  <div className="preview-item">
                    <span className="preview-item__icon preview-item__icon--blue">
                      <i className="bi bi-search" aria-hidden="true" />
                    </span>
                    <span>
                      <strong>Explore opportunities</strong>
                      <small>Keep your search organized</small>
                    </span>
                  </div>
                  <div className="preview-item">
                    <span className="preview-item__icon preview-item__icon--gold">
                      <i className="bi bi-signpost-split" aria-hidden="true" />
                    </span>
                    <span>
                      <strong>Plan your next move</strong>
                      <small>Take progress one step at a time</small>
                    </span>
                  </div>
                  <div className="preview-footer">
                    <i className="bi bi-info-circle" aria-hidden="true" />
                    Product modules will be added in phases.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-principles">
          <div className="container">
            <div className="landing-principles__heading">
              <p className="page-header__eyebrow">Built around your process</p>
              <h2>One workspace, thoughtfully developed.</h2>
            </div>
            <div className="row g-3">
              <div className="col-md-4">
                <article className="principle-card">
                  <i className="bi bi-person-lines-fill" aria-hidden="true" />
                  <h3>Know your story</h3>
                  <p>Keep your professional information organized as the platform grows.</p>
                </article>
              </div>
              <div className="col-md-4">
                <article className="principle-card">
                  <i className="bi bi-compass" aria-hidden="true" />
                  <h3>Navigate with intent</h3>
                  <p>Bring discovery and planning tools into one future workflow.</p>
                </article>
              </div>
              <div className="col-md-4">
                <article className="principle-card">
                  <i className="bi bi-graph-up-arrow" aria-hidden="true" />
                  <h3>Make progress visible</h3>
                  <p>Build a clearer view of your search as real features arrive.</p>
                </article>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer container">
        <span>CareerPilot AI</span>
        <span>Helping you move forward, one step at a time.</span>
      </footer>
    </div>
  )
}

export default LandingPage
