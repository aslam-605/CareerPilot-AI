import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import ApiConnectionTest from './ApiConnectionTest.jsx'
import { useAuth } from '../context/useAuth.js'

function TopNavigation({ title, onMenuClick, sidebarOpen }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  async function handleLogout() {
    setIsLoggingOut(true)
    try {
      await logout()
      navigate('/login', {
        replace: true,
        state: { notice: 'You have signed out.' },
      })
    } catch {
      navigate('/login', {
        replace: true,
        state: {
          notice:
            'Your local session was cleared, but the server could not confirm sign-out. Reconnect and sign in again.',
        },
      })
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <header className="top-navigation">
      <div className="top-navigation__left">
        <button
          className="btn btn-light menu-toggle"
          type="button"
          aria-label="Toggle navigation"
          aria-expanded={sidebarOpen}
          onClick={onMenuClick}
        >
          <i className="bi bi-list" aria-hidden="true" />
        </button>
        <div>
          <p className="top-navigation__eyebrow">Workspace</p>
          <h1 className="top-navigation__title">{title}</h1>
        </div>
      </div>
      <div className="top-navigation__right">
        <ApiConnectionTest compact />
        <span className="top-navigation__email" title={user?.email}>
          {user?.email}
        </span>
        <button
          className="btn btn-outline-secondary btn-sm top-navigation__logout"
          disabled={isLoggingOut}
          onClick={handleLogout}
          type="button"
        >
          {isLoggingOut ? (
            <span className="spinner-border spinner-border-sm" aria-label="Signing out" />
          ) : (
            <i className="bi bi-box-arrow-right" aria-hidden="true" />
          )}
          <span>Sign out</span>
        </button>
        <Link className="top-navigation__home" to="/">
          <i className="bi bi-box-arrow-up-right" aria-hidden="true" />
          <span>Home</span>
        </Link>
      </div>
    </header>
  )
}

export default TopNavigation
