import { Link } from 'react-router-dom'

function NotFoundPage() {
  return (
    <main className="not-found-page">
      <div className="not-found-card">
        <span className="brand-mark" aria-hidden="true">CP</span>
        <p className="page-header__eyebrow">Page not found</p>
        <h1>We could not find that page.</h1>
        <p>Return to the landing page or open your workspace.</p>
        <Link className="btn btn-primary" to="/">
          Back to home
        </Link>
      </div>
    </main>
  )
}

export default NotFoundPage
