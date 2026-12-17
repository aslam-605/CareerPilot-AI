import { Link, NavLink } from 'react-router-dom'

import { navigationSections } from '../config/navigation.js'

function Sidebar({ isOpen, onNavigate }) {
  return (
    <aside className={`sidebar${isOpen ? ' sidebar--open' : ''}`}>
      <Link className="brand-lockup" to="/dashboard" onClick={onNavigate}>
        <span className="brand-mark" aria-hidden="true">
          CP
        </span>
        <span className="brand-name">
          CareerPilot
          <small>AI workspace</small>
        </span>
      </Link>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {navigationSections.map((section) => (
          <section className="nav-section" key={section.label}>
            <h2 className="nav-section__label">{section.label}</h2>
            <ul className="nav-list">
              {section.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    className={({ isActive }) =>
                      `sidebar-link${isActive ? ' sidebar-link--active' : ''}`
                    }
                    end={item.to === '/dashboard'}
                    to={item.to}
                    onClick={onNavigate}
                  >
                    <i className={`bi ${item.icon}`} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="sidebar-footer__mark" aria-hidden="true">
          <i className="bi bi-compass" />
        </span>
        <div>
          <strong>CareerPilot AI</strong>
          <small>Foundation workspace</small>
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
